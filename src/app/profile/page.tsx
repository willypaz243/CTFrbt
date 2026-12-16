import { redirect } from "next/navigation";

// The profile opens in the console; this keeps old links working.
export default function Profile() {
  redirect("/dashboard");
}
