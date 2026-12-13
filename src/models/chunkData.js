import mongoose from "mongoose";

const chunkDataSchema = new mongoose.Schema(
  {
    documentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "document",
      required: true,
      index: true,
    },

    text: {
      type: String,
      required: true,
    },

    chunkIndex: {
      type: Number,
      required: true,
    },

    embedding: {
      type: [Number],
      required: true,
      validate: {
        validator: (value) => value.length === 384,
        message: "Embedding must contain exactly 384 dimensions.",
      },
    },

    metadata: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
  },
  { timestamps: true },
);

const chunkData =
  mongoose.models.chunkData || mongoose.model("chunkData", chunkDataSchema);

export default chunkData;
