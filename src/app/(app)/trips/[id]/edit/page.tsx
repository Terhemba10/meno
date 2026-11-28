import { notFound } from "next/navigation";
import { TripForm } from "../../new/trip-form";
import { requireUser } from "@/server/auth/current";
import { db } from "@/server/db";
import { getTrip } from "@/server/repo";
import { airportByCode } from "@/server/airports";

export const metadata = { title: "Edit trip" };

export default async function EditTripPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  const t = await getTrip((await db()), user.id, id); // scoped to the user: another user's id is a 404
  if (!t) notFound();
  return (
    <TripForm
      tripId={t.id}
      initial={{
        name: t.name,
        fromHit: airportByCode(t.from_code),
        toHit: airportByCode(t.to_code),
        tripType: t.trip_type,
        dateFrom: t.date_from,
        dateTo: t.date_to,
        returnFrom: t.return_from ?? "",
        returnTo: t.return_to ?? "",
        adults: t.adults,
        cabin: t.cabin,
        maxStops: t.max_stops,
        maxLayoverH: t.max_layover_h,
        allowOvernightChange: !!t.allow_overnight_change,
        nightFrom: t.night_from ?? "",
        nightTo: t.night_to ?? "",
        minPrice: t.min_price,
        maxPrice: t.max_price,
        currency: t.currency,
        passengerName: t.passenger_name ?? "",
      }}
    />
  );
}
