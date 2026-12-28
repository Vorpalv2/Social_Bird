import { Files } from "files-sdk";
import { neon } from "files-sdk/neon";

export const mediaBucket = new Files({
  adapter: neon({ bucket: "media" }),
});
