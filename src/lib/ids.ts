import { customAlphabet } from "nanoid";

const ALPHABET = "0123456789abcdefghijklmnopqrstuvwxyz";
const gen = customAlphabet(ALPHABET, 12);

export const newItemId = () => `itm_${gen()}`;
export const newAssetId = () => `ast_${gen()}`;
export const newTagId = () => `tag_${gen()}`;
export const newCollectionId = () => `col_${gen()}`;
export const newAuditId = () => `aud_${gen()}`;
export const newAdminId = () => `adm_${gen()}`;
