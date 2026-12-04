import { redirect } from "next/navigation";

/** Ask AirPairy became Pairy, the assistant in the corner of every dashboard page: old links open it. */
export default function AskAirPairyMoved() {
  redirect("/dashboard?pairy=open");
}
