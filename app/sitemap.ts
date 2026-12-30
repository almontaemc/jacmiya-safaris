import type { MetadataRoute } from "next";
import { allTours } from "@/data/tours";

const SITE_URL = "https://www.jacmiyasafaris.com";

// Public pages only. /admin and the review form are left out on purpose.
export default function sitemap(): MetadataRoute.Sitemap {
  const pages = ["/", "/tours", "/destinations", "/about", "/contact"];
  const tours = allTours.map((tour) => `/tours/${tour.id}`);
  return [...pages, ...tours].map((path) => ({ url: `${SITE_URL}${path}` }));
}
