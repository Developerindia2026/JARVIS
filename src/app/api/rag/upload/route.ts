import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import jwt, { JwtPayload } from "jsonwebtoken";
import ConnectDB from "@/lib/database";
import Document from "@/models/document";
import chunkData from "@/models/chunkData";
import { loadDocument } from "@/lib/vector/textExtract";
import { ChunkSplitter } from "@/lib/vector/chunkSplitter";
import { EmbeddingDocument } from "@/lib/vector/embedding";

export async function POST(request: Request) {
  let documentId: string | null = null;

  try {
    await ConnectDB();

    const cookieStore = await cookies();

    const token = await cookieStore.get("token")?.value;

    if (!token) {
      return NextResponse.json(
        { success: false, message: "Unauthorized" },
        { status: 401 },
      );
    }

    const decoded = jwt.verify(
      token,
      process.env.JWTKEY!,
    ) as unknown as JwtPayload & {
      id: string;
    };

    if (!decoded.id || typeof decoded.id !== "string") {
      return NextResponse.json(
        { message: "Invalid token payload" },
        { status: 401 },
      );
    }

    const userId = decoded.id;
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
