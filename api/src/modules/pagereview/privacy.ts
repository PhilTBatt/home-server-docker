import { bytesOn, type PersonalStore } from "../privacy/stores.js";
import { pageReviewFile, reviewNoteMost, type PageReview } from "./review.js";

export function pageReviewStore(review: PageReview, file = pageReviewFile): PersonalStore {
  return {
    id: "page-review",
    title: "Your page review",
    holds: `Each wall page you've sorted: its pile (finished, needs work or binned), the note you typed for one that needs work (up to ${reviewNoteMost} characters) and when you sorted it`,
    kept: "Until you put a page back to not reviewed or clear the review on the phone; Forget here clears every pile and note, which brings binned pages back",
    place: "disk",
    async count() {
      const held = await review.kept().catch(() => null);
      return { items: held?.items ?? null, unit: "pages", bytes: await bytesOn([file]), oldest: held?.oldest ?? null };
    },
    async forget() {
      await review.clear();
      return "forgot";
    },
  };
}
