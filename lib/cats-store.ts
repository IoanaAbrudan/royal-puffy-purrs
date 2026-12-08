import { access } from "node:fs/promises";
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import path from "node:path";

import {
  catsContent,
  type CatListing,
  type CatListingRecord,
} from "@/content/cats";
import { getKvRestConfig, kvRestCommand } from "@/lib/kv-rest";

const DATA_DIR = path.join(process.cwd(), "data");
const DATA_FILE = path.join(DATA_DIR, "cats.json");
const CATS_DIR = path.join(process.cwd(), "public", "cats");
const CATS_KV_KEY = "royal-puffy-purrs:cats-store";

export type CatsStoreData = {
  imageVersion: number;
  cats: CatListingRecord[];
};

// sharp is a native module and is only needed when processing an upload.
// Importing it lazily keeps plain store reads from depending on it loading.
async function loadSharp() {
  const { default: sharp } = await import("sharp");
  return sharp;
}

function defaultStore(): CatsStoreData {
  return {
    imageVersion: catsContent.imageVersion,
    cats: catsContent.cats.map((cat) => ({ ...cat })),
  };
}

function normalizeStore(parsed: CatsStoreData): CatsStoreData {
  const seen = new Set<string>();
  return {
    imageVersion:
      typeof parsed.imageVersion === "number"
        ? parsed.imageVersion
        : catsContent.imageVersion,
    cats: (parsed.cats ?? []).filter((cat) => {
      if (!cat?.id || seen.has(cat.id)) return false;
      seen.add(cat.id);
      return true;
    }),
  };
}

function parseStorePayload(result: unknown): CatsStoreData | null {
  if (result == null) return null;

  if (typeof result === "string") {
    if (!result) return null;
    return normalizeStore(JSON.parse(result) as CatsStoreData);
  }

  if (typeof result === "object") {
    return normalizeStore(result as CatsStoreData);
  }

  return null;
}

async function readStoreFromKv(): Promise<CatsStoreData | null> {
  const config = getKvRestConfig();
  if (!config) return null;

  const result = await kvRestCommand(config, ["GET", CATS_KV_KEY]);
  return parseStorePayload(result);
}

async function writeStoreToKv(data: CatsStoreData) {
  const config = getKvRestConfig();
  if (!config) {
    throw new Error("Cat store KV is not configured");
  }
  await kvRestCommand(config, ["SET", CATS_KV_KEY, JSON.stringify(data)]);
}

function fileStoreAllowed() {
  return (
    process.env.NODE_ENV !== "production" ||
    process.env.CATS_STORE === "file"
  );
}

async function readStore(): Promise<CatsStoreData> {
  if (getKvRestConfig()) {
    try {
      const fromKv = await readStoreFromKv();
      if (fromKv) return fromKv;
    } catch (error) {
      console.error("Falling back after cats KV read failure", error);
    }
    return defaultStore();
  }

  try {
    const raw = await readFile(DATA_FILE, "utf8");
    return normalizeStore(JSON.parse(raw) as CatsStoreData);
  } catch {
    const defaults = defaultStore();
    if (fileStoreAllowed()) {
      try {
        await mkdir(DATA_DIR, { recursive: true });
        await writeFile(DATA_FILE, JSON.stringify(defaults, null, 2), "utf8");
      } catch {
        // Vercel and other read-only environments use bundled defaults in memory.
      }
    }
    return defaults;
  }
}

async function ensureDataFile() {
  await readStore();
}

async function writeStore(data: CatsStoreData) {
  if (getKvRestConfig()) {
    await writeStoreToKv(data);
    return;
  }

  if (!fileStoreAllowed()) {
    throw new Error(
      "Cat store is not configured for production. Set UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN.",
    );
  }

  await mkdir(DATA_DIR, { recursive: true });
  await writeFile(DATA_FILE, JSON.stringify(data, null, 2), "utf8");
}

async function catImageExists(imagePath?: string) {
  if (!imagePath) return false;
  const relative = imagePath.replace(/^\//, "");
  try {
    await access(path.join(process.cwd(), "public", relative));
    return true;
  } catch {
    return false;
  }
}

export function toPublicCat(
  cat: CatListingRecord,
  imageVersion: number,
): CatListing {
  const imageSources =
    cat.images && cat.images.length > 0
      ? cat.images
      : cat.imagePath
        ? [
            {
              imagePath: cat.imagePath,
              imageAlt: cat.imageAlt ?? `${cat.name} — ${cat.breed}`,
            },
          ]
        : [];

  const images = imageSources.map((item) => ({
    image: `${item.imagePath}?v=${imageVersion}`,
    imageAlt: item.imageAlt,
  }));

  const primary = images[0];

  return {
    id: cat.id,
    name: cat.name,
    breed: cat.breed,
    age: cat.age,
    temperament: cat.temperament,
    color: cat.color,
    status: cat.status,
    priceGbp: cat.priceGbp,
    ...(primary
      ? {
          image: primary.image,
          imageAlt: primary.imageAlt,
          images,
        }
      : {}),
  };
}

export async function getCats(): Promise<{
  imageVersion: number;
  cats: CatListing[];
}> {
  const store = await readStore();
  const cats: CatListing[] = [];

  for (const cat of store.cats) {
    const imageSources =
      cat.images && cat.images.length > 0
        ? cat.images
        : cat.imagePath
          ? [
              {
                imagePath: cat.imagePath,
                imageAlt: cat.imageAlt ?? `${cat.name} — ${cat.breed}`,
              },
            ]
          : [];

    const images = [];
    for (const item of imageSources) {
      if (await catImageExists(item.imagePath)) {
        images.push({
          image: `${item.imagePath}?v=${store.imageVersion}`,
          imageAlt: item.imageAlt,
        });
      }
    }

    const primary = images[0];
    cats.push({
      id: cat.id,
      name: cat.name,
      breed: cat.breed,
      age: cat.age,
      temperament: cat.temperament,
      color: cat.color,
      status: cat.status,
      priceGbp: cat.priceGbp,
      ...(primary
        ? {
            image: primary.image,
            imageAlt: primary.imageAlt,
            images,
          }
        : {}),
    });
  }

  return {
    imageVersion: store.imageVersion,
    cats,
  };
}

export async function getCatsStore(): Promise<CatsStoreData> {
  return readStore();
}

// Never throws: the seller dashboard renders from bundled defaults rather than
// failing the whole page when the store cannot be read.
export async function getCatsStoreSafe(): Promise<CatsStoreData> {
  try {
    return await readStore();
  } catch (error) {
    console.error("Falling back to bundled cat defaults", error);
    return defaultStore();
  }
}

export async function updateCat(
  id: string,
  updates: Partial<Omit<CatListingRecord, "id">>,
) {
  const store = await readStore();
  const index = store.cats.findIndex((cat) => cat.id === id);
  if (index === -1) throw new Error("Cat not found");

  store.cats[index] = { ...store.cats[index], ...updates };
  await writeStore(store);
  return store.cats[index];
}

export async function createCat(cat: CatListingRecord) {
  const store = await readStore();
  if (store.cats.some((item) => item.id === cat.id)) {
    throw new Error("Cat id already exists");
  }

  store.cats.push(cat);
  await writeStore(store);
  return cat;
}

async function unlinkUploadedCatImage(id: string) {
  // Uploads are always written as /cats/<id>.jpg. Avoid removing bundled gallery
  // assets that ship with the deployment (e.g. duchess-mabel-1.jpg).
  try {
    await unlink(path.join(CATS_DIR, `${id}.jpg`));
  } catch {
    // file may not exist or filesystem may be read-only in production
  }
}

export async function deleteCat(id: string) {
  const store = await readStore();
  const cat = store.cats.find((item) => item.id === id);
  if (!cat) throw new Error("Cat not found");

  store.cats = store.cats.filter((item) => item.id !== id);
  await writeStore(store);
  await unlinkUploadedCatImage(id);
}

export async function uploadCatImage(id: string, file: File) {
  const store = await readStore();
  const index = store.cats.findIndex((cat) => cat.id === id);
  if (index === -1) throw new Error("Cat not found");

  await mkdir(CATS_DIR, { recursive: true });
  const buffer = Buffer.from(await file.arrayBuffer());
  const filename = `${id}.jpg`;
  const outputPath = path.join(CATS_DIR, filename);

  const sharp = await loadSharp();
  await sharp(buffer)
    .rotate()
    .resize(2560, 2560, {
      fit: "inside",
      withoutEnlargement: false,
      kernel: sharp.kernel.lanczos3,
    })
    .sharpen({ sigma: 0.8 })
    .jpeg({ quality: 94, mozjpeg: true, chromaSubsampling: "4:4:4" })
    .toFile(outputPath);

  store.cats[index].imagePath = `/cats/${filename}`;
  if (!store.cats[index].imageAlt) {
    store.cats[index].imageAlt =
      `${store.cats[index].name} — ${store.cats[index].breed}`;
  }
  store.imageVersion += 1;
  await writeStore(store);

  return {
    cat: store.cats[index],
    imageVersion: store.imageVersion,
  };
}

export async function deleteCatImage(id: string) {
  const store = await readStore();
  const index = store.cats.findIndex((cat) => cat.id === id);
  if (index === -1) throw new Error("Cat not found");

  if (store.cats[index].imagePath) {
    await unlinkUploadedCatImage(id);
    delete store.cats[index].imagePath;
    delete store.cats[index].imageAlt;
  }

  store.imageVersion += 1;
  await writeStore(store);
  return store.imageVersion;
}

export async function catHasImage(id: string) {
  const store = await readStore();
  const cat = store.cats.find((item) => item.id === id);
  if (!cat?.imagePath) return false;
  return catImageExists(cat.imagePath);
}
