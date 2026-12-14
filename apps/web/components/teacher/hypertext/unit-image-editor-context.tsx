"use client";
import { createContext } from "react";
import type { OnlineImageResult } from "./ImageCredit";
export type UnitImageRequest = {
  unitId: string;
  title: string;
  imageUrl: string | null;
  preview: (url: string | null | undefined) => void;
  apply: (url: string | null) => Promise<void>;
  upload: (file: File) => Promise<void>;
  searchOnline: (query: string) => Promise<OnlineImageResult[]>;
  importOnline: (selection: string, alt: string) => Promise<void>;
};
export const UnitImageEditorContext = createContext<
  ((request: UnitImageRequest) => void) | null
>(null);
