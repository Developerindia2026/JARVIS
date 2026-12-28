import { NextResponse } from "next/server";
import { getSession } from "@/lib/session";
import ConnectDB from "@/lib/database";
import Document from "@/models/document";
import chunkData from "@/models/chunkData";
import { loadDocument, SUPPORTED_EXTENSIONS } from "@/lib/vector/textExtract";
import { ChunkSplitter } from "@/lib/vector/chunkSplitter";
import { EmbeddingDocument } from "@/lib/vector/embedding";

const MAX_FILE_BYTES = 20 * 1024 * 1024;

export async function POST(request: Request) {
  let documentId: string | null = null;

  try {
    const session = await getSession();

    if (!session) {
      return NextResponse.json(
        { success: false, message: "Please login first" },
        { status: 401 },
      );
    }

    const userId = session.id;
    //recived uploaded file

    const formData = await request.formData();

    const file = formData.get("file");

    if (!(file instanceof File)) {
      return NextResponse.json(
        { success: false, message: "Please upload a valid file" },
        { status: 400 },
      );
    }

    const extension = file.name.split(".").pop()?.toLowerCase();

    if (!extension || !SUPPORTED_EXTENSIONS.includes(extension)) {
      return NextResponse.json(
        { success: false, message: "Only PDF, DOCX, CSV, PPTX and TXT files are supported" },
        { status: 400 },
      );
    }

    if (file.size > MAX_FILE_BYTES) {
      return NextResponse.json(
        { success: false, message: "File is larger than 20 MB" },
        { status: 413 },
      );
    }

    await ConnectDB();

    const document = await Document.create({
      filename: file.name,
      filetype: extension,
      status: "pending",
      totalchunk: 0,
      userId: userId,
    });

    documentId = document._id.toString();

    // 4. Extract text using LangChain loaders
    const extractedDocuments = await loadDocument(file);

    // 5. Split extracted text into chunks
    const chunks = [];

    for (const extractedDoc of extractedDocuments) {
      // Blank or scanned pages have no text; skip them instead of failing the file
      if (!extractedDoc.pageContent.trim()) continue;
      const splitDocs = await ChunkSplitter(extractedDoc.pageContent);
      chunks.push(...splitDocs);
    }

    if (!chunks.length) {
      throw new Error("No text chunks generated");
    }

    // 6. Generate embeddings
    const texts = chunks.map((chunk) => chunk.pageContent);

    const embeddings = await EmbeddingDocument(texts);

    if (embeddings.length !== chunks.length) {
      throw new Error("Embedding count does not match chunk count");
    }

    // 7. Save chunks and embeddings in MongoDB
    const chunkRecords = chunks.map((chunk, index) => ({
      documentId: document._id,
      text: chunk.pageContent,
      chunkIndex: index,
      embedding: embeddings[index],

      metadata: {
        ...chunk.metadata,
        filename: file.name,
        filetype: extension,
        userId,
      },
    }));

    await chunkData.insertMany(chunkRecords);

    // 8. Update document status
    await Document.findByIdAndUpdate(document._id, {
      status: "success",
      totalchunk: chunks.length,
    });

    return NextResponse.json({
      success: true,
      message: "Document uploaded and processed successfully",
      documentId,
      totalChunks: chunks.length,
    });
  } catch (error) {
    console.error("RAG Upload Error:", error);

    if (documentId) {
      await Document.findByIdAndUpdate(documentId, {
        status: "failed",
      }).catch(console.error);
    }

    return NextResponse.json(
      {
        success: false,
        message:
          error instanceof Error ? error.message : "Internal server error",
      },
      { status: 500 },
    );
  }
}
