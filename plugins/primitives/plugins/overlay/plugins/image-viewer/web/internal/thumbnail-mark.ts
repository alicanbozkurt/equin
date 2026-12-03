/** The tones a thumbnail can be marked in (`ViewerThumbnail`'s `marked`). */
export type ThumbnailMark = "destructive" | "primary";

/** The ring each mark draws, inside the thumbnail's own box. */
export const MARK_CLASS: Record<ThumbnailMark, string> = {
  destructive: "state-ring outline-destructive",
  primary: "state-ring outline-primary",
};
