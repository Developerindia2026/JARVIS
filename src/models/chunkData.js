import mongoose from "mongoose";

const chunkDataSchema = new mongoose.Schema(
  {
    text: {
      type: String,
      required: true,
    },

    embedding: {
      type: [Number],
      required: true,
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
