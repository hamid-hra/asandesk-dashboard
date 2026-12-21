import { redirect } from "next/navigation";

export default function HAPage() {
  redirect("/server?tab=ha");
}
