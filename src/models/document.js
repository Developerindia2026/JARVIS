import mongoose from "mongoose";

const documentSchema = new mongoose.Schema(
  {
    filename: {
      type: String,
      required: true,
    },
    filetype: {
      type: String,
      required: true,
    },
    status: {
      type: String,
      enum: ["success", "pending", "decline"],
      default: "pending",
    },
    totalchunk: {
      type: Number,
      required: true,
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "user",
      required: true,
    },
  },
  {
    timestamps: true,
  },
);

const document =
  mongoose.models("document") || mongoose.model("document", documentSchema);

export default document;
