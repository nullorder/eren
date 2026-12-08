import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { CardRepository, parseCard, toMccMap, type Card, type Category } from "@nullorder/eren";
import { zCaseFile, type CaseFile } from "./cases.js";

/**
 * Data lives as JSON on disk so it can ship as versioned files and be updated
 * without a rebuild. Anything needing a recompile to change does not belong here.
 */
const dataRoot = fileURLToPath(new URL("../", import.meta.url));

export const CARDS_DIR = join(dataRoot, "cards");
export const CASES_DIR = join(dataRoot, "known-good");
export const MCC_FILE = join(dataRoot, "mcc", "mcc-categories.json");
export const CARD_SET_FILE = join(dataRoot, "card-set.json");

export interface CardSetEntry {
  cardId: string;
  issuer: string;
  productName: string;
  tier: string;
  note?: string;
}

/** The target set: what "the 50 cards" actually means, and what is left to do. */
export function loadCardSet(file: string = CARD_SET_FILE): CardSetEntry[] {
  const raw = JSON.parse(readFileSync(file, "utf8")) as { cards: CardSetEntry[] };
  return raw.cards;
}

export interface LoadedCard {
  card: Card;
  /** Path on disk, so a validation failure can name the file to fix. */
  path: string;
}

/**
 * Reads every card version: one directory per card, one file per effective-from
 * date. A change in terms adds a file rather than editing one.
 */
export function loadCardFiles(dir: string = CARDS_DIR): LoadedCard[] {
  const out: LoadedCard[] = [];
  for (const cardDir of listDirs(dir)) {
    for (const file of listJson(join(dir, cardDir))) {
      const path = join(dir, cardDir, file);
      const raw: unknown = JSON.parse(readFileSync(path, "utf8"));
      let card: Card;
      try {
        card = parseCard(raw);
      } catch (error) {
        throw new Error(`${path}\n${(error as Error).message}`);
      }
      if (card.cardId !== cardDir) {
        throw new Error(`${path}: cardId "${card.cardId}" does not match directory "${cardDir}"`);
      }
      if (file !== `${card.effectiveFrom}.json`) {
        throw new Error(
          `${path}: filename should be "${card.effectiveFrom}.json" to match effectiveFrom`,
        );
      }
      out.push({ card, path });
    }
  }
  return out;
}

export function loadRepository(dir: string = CARDS_DIR): CardRepository {
  return new CardRepository(loadCardFiles(dir).map((l) => l.card));
}

export interface LoadedCases {
  file: CaseFile;
  path: string;
}

export function loadCaseFiles(dir: string = CASES_DIR): LoadedCases[] {
  return listJson(dir).map((name) => {
    const path = join(dir, name);
    const raw: unknown = JSON.parse(readFileSync(path, "utf8"));
    const parsed = zCaseFile.safeParse(raw);
    if (!parsed.success) {
      const detail = parsed.error.issues
        .map((i) => `  ${i.path.join(".") || "<root>"}: ${i.message}`)
        .join("\n");
      throw new Error(`invalid case file ${path}:\n${detail}`);
    }
    return { file: parsed.data, path };
  });
}

export function loadMccCategories(file: string = MCC_FILE): Map<string, Category> {
  const raw: unknown = JSON.parse(readFileSync(file, "utf8"));
  return toMccMap(raw as Record<string, string>);
}

function listDirs(dir: string): string[] {
  return readdirSync(dir)
    .filter((name) => !name.startsWith("."))
    .filter((name) => statSync(join(dir, name)).isDirectory())
    .sort();
}

function listJson(dir: string): string[] {
  return readdirSync(dir)
    .filter((name) => name.endsWith(".json"))
    .sort();
}
