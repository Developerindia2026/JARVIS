import { Document } from "@langchain/core/documents";
import { PDFLoader } from "@langchain/community/document_loaders/fs/pdf";
import { DocxLoader } from "@langchain/community/document_loaders/fs/docx";
import { CSVLoader } from "@langchain/community/document_loaders/fs/csv";
import { PPTXLoader } from "@langchain/community/document_loaders/fs/pptx";
import { TextLoader } from "@langchain/classic/document_loaders/fs/text";

import { mkdtemp, writeFile, rm } from "fs/promises";
import { tmpdir } from "os";
import path from "path";

export const SUPPORTED_EXTENSIONS = ["pdf", "docx", "csv", "pptx", "txt"];

export async function loadDocument(file: File): Promise<Document[]> {
  const extension = file.name.split(".").pop()?.toLowerCase();

  if (!extension || !SUPPORTED_EXTENSIONS.includes(extension)) {
    throw new Error("Unsupported file format");
  }

  const tempDir = await mkdtemp(path.join(tmpdir(), "rag-"));
  const filePath = path.join(tempDir, `upload.${extension}`);

  try {
    const buffer = Buffer.from(await file.arrayBuffer());
    await writeFile(filePath, buffer);

    let loader;

    switch (extension) {
      case "pdf":
        loader = new PDFLoader(filePath);
        break;

      case "docx":
        loader = new DocxLoader(filePath);
        break;

      case "csv":
        loader = new CSVLoader(filePath);
        break;

      case "pptx":
        loader = new PPTXLoader(filePath);
        break;

      case "txt":
        loader = new TextLoader(filePath);
        break;

      default:
        throw new Error("Unsupported file format");
    }

    const documents = await loader.load();

    if (!documents.length || !documents.some((doc) => doc.pageContent.trim())) {
      throw new Error("No readable text found in file");
    }

    return documents.map(
      (doc) =>
        new Document({
          pageContent: doc.pageContent,
          metadata: {
            ...doc.metadata,
            filename: file.name,
            filetype: extension,
          },
        }),
    );
  } finally {
    await rm(tempDir, { recursive: true, force: true });
  }
}
