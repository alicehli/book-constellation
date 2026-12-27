/** What the link-preview cards share. They are drawn by next/og, which knows only inline styles and flexbox. */

import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";

export const CARD_SIZE = { width: 1200, height: 630 };
export const CARD_BACKGROUND = "#070714";

export async function renderCard(card: React.ReactElement): Promise<ImageResponse> {
  const inter = await readFile(join(process.cwd(), "src/assets/Inter-SemiBold.ttf"));
  return new ImageResponse(card, {
    ...CARD_SIZE,
    fonts: [{ name: "Inter", data: inter, weight: 600, style: "normal" }],
  });
}
