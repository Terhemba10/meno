import { TripForm } from "./trip-form";
import { requireUser } from "@/server/auth/current";

export const metadata = { title: "New trip" };

export default async function NewTripPage() {
  await requireUser();
  return <TripForm />;
}
