import type { Metadata } from "next";
import TourDetailClient from "@/components/TourDetailClient";
import { allTours } from "@/data/tours";

const SITE_URL = "https://www.jacmiyasafaris.com";
const BRAND = " | Jacmiya Safaris";

type Props = { params: Promise<{ id: string }> };

function findTour(id: string) {
  return allTours.find((t) => String(t.id) === id) ?? null;
}

// Adds whole highlights while they fit, so Google does not cut one off mid-phrase.
function describe(tour: (typeof allTours)[number]): string {
  let text = `${tour.duration} in ${tour.destination} from USD ${tour.priceusd.toLocaleString("en-US")} per person`;
  tour.highlights.forEach((h, i) => {
    const next = `${text}${i === 0 ? ": " : ", "}${h}`;
    if (next.length <= 154) text = next;
  });
  return `${text}.`;
}

export function generateStaticParams() {
  return allTours.map((t) => ({ id: String(t.id) }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const tour = findTour(id);
  // Not a published tour: keep it out of Google.
  if (!tour) return { title: `Tour${BRAND}`, robots: { index: false } };

  const title = tour.title.length + BRAND.length <= 60 ? tour.title + BRAND : tour.title;
  const description = describe(tour);
  const url = `${SITE_URL}/tours/${tour.id}`;
  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: { title, description, url, type: "website", siteName: "Jacmiya Safaris", images: [`${SITE_URL}${tour.image}`] },
  };
}

export default async function TourPage({ params }: Props) {
  const { id } = await params;
  return <TourDetailClient key={id} id={id} published={findTour(id)} />;
}
