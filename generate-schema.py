"""Generate static JSON-LD from site data files.

Run from the repository root:

    python generate-schema.py

This keeps Rich Results schema in sync with the same JSON sources used by the
site UI. Future admin tooling should update site/data/events.json and
site/data/menus.json, then run this script before deploy.
"""

from __future__ import annotations

import json
import re
from html import escape
from datetime import date
from pathlib import Path
from typing import Any


ROOT = Path(__file__).resolve().parent
SITE = ROOT / "site"
BASE_URL = "https://www.whistlestopgrill.com/"
RESTAURANT_ID = f"{BASE_URL}#restaurant"
WEBSITE_ID = f"{BASE_URL}#website"
ORDER_URL = "https://www.whistlestopgrill.com/online-ordering"
PHONE = "+17277261956"
EMAIL = "admin@whistlestopgrill.com"


def abs_url(path: str) -> str:
    return BASE_URL + path.lstrip("/")


def read_json(path: Path) -> Any:
    return json.loads(path.read_text(encoding="utf-8"))


def write_jsonld(page: Path, graph: list[dict[str, Any]]) -> None:
    data = {"@context": "https://schema.org", "@graph": graph}
    jsonld = json.dumps(data, indent=2, ensure_ascii=False)
    block = f'<script type="application/ld+json">\n{jsonld}\n  </script>'
    text = page.read_text(encoding="utf-8")
    pattern = re.compile(
        r'<script type="application/ld\+json">.*?</script>',
        flags=re.DOTALL,
    )
    if pattern.search(text):
        text = pattern.sub(block, text, count=1)
    else:
        text = text.replace("</head>", f"{block}\n</head>", 1)
    page.write_text(text, encoding="utf-8", newline="")


def write_visibility_meta(
    page: Path,
    *,
    page_url: str,
    title: str,
    description: str,
    image: str,
) -> None:
    """Keep social previews and crawler directives consistent across public pages."""
    marker_start = "  <!-- generated:visibility-meta:start -->"
    marker_end = "  <!-- generated:visibility-meta:end -->"
    safe_title = escape(title, quote=True)
    safe_description = escape(description, quote=True)
    safe_url = escape(page_url, quote=True)
    safe_image = escape(abs_url(image), quote=True)
    block = "\n".join(
        [
            marker_start,
            '  <meta name="robots" content="index, follow, max-image-preview:large" />',
            '  <meta property="og:type" content="website" />',
            '  <meta property="og:site_name" content="Whistle Stop Grill &amp; Bar" />',
            '  <meta property="og:locale" content="en_US" />',
            f'  <meta property="og:title" content="{safe_title}" />',
            f'  <meta property="og:description" content="{safe_description}" />',
            f'  <meta property="og:url" content="{safe_url}" />',
            f'  <meta property="og:image" content="{safe_image}" />',
            '  <meta property="og:image:alt" content="Whistle Stop Grill &amp; Bar in Safety Harbor, Florida" />',
            '  <meta name="twitter:card" content="summary_large_image" />',
            f'  <meta name="twitter:title" content="{safe_title}" />',
            f'  <meta name="twitter:description" content="{safe_description}" />',
            f'  <meta name="twitter:image" content="{safe_image}" />',
            marker_end,
        ]
    )
    text = page.read_text(encoding="utf-8")
    pattern = re.compile(
        rf"{re.escape(marker_start)}.*?{re.escape(marker_end)}",
        flags=re.DOTALL,
    )
    if pattern.search(text):
        text = pattern.sub(block, text, count=1)
    else:
        text = text.replace("</head>", f"{block}\n</head>", 1)
    page.write_text(text, encoding="utf-8", newline="")


def load_site() -> dict[str, Any]:
    return read_json(SITE / "data" / "site.json")


def load_reviews() -> dict[str, Any]:
    return read_json(SITE / "data" / "reviews.json")


def ordering_channels(site: dict[str, Any] | None = None) -> dict[str, bool]:
    data = site if site is not None else load_site()
    raw = data.get("ordering", {}).get("channels", {})
    return {
        "toastPickup": raw.get("toastPickup") is True,
        "doorDash": raw.get("doorDash") is True,
        "uberEats": raw.get("uberEats") is True,
    }


def restaurant_schema() -> dict[str, Any]:
    site = load_site()
    business = site.get("business", {})
    social = site.get("social", {})
    links = site.get("links", {})
    seo = site.get("seo", {})
    hours = site.get("hours", {})
    channels = ordering_channels(site)
    order_target = (
        links.get("toastCheckout") or links.get("orderOnline", ORDER_URL)
        if channels["toastPickup"]
        else abs_url("order.html")
    )

    return {
        "@type": ["Organization", "Restaurant"],
        "@id": RESTAURANT_ID,
        "name": business.get("name", "Whistle Stop Grill & Bar"),
        "alternateName": "Whistle Stop Grill and Bar",
        "url": BASE_URL,
        "logo": abs_url("assets/logo.webp"),
        "image": [
            abs_url("assets/gallery/WSSunset.webp"),
            abs_url("assets/gallery/WSBar.webp"),
            abs_url("assets/gallery/WSFood.webp"),
            abs_url("assets/gallery/WSGoodTimes.webp"),
        ],
        "description": business.get(
            "description",
            (
                "Safety Harbor's landmark grill and bar since 1995, serving "
                "American bar-and-grill favorites, cocktails, 18 taps, live music, "
                "and dog-friendly open-air patio dining on Main Street."
            ),
        ),
        "slogan": business.get("tagline", "Old Florida / New Vibe"),
        "foundingDate": business.get("founded", "1995"),
        "telephone": business.get("phone", PHONE),
        "email": business.get("email", EMAIL),
        "priceRange": seo.get("priceRange", "$$"),
        "servesCuisine": seo.get(
            "cuisines", ["American", "Bar & Grill", "Burgers", "Seafood", "Pub Food"]
        ),
        "acceptsReservations": seo.get("acceptsReservations", False),
        "hasMenu": {"@id": abs_url("menu.html#menu")},
        "potentialAction": {
            "@type": "OrderAction",
            "target": {
                "@type": "EntryPoint",
                "urlTemplate": order_target,
                "actionPlatform": [
                    "https://schema.org/DesktopWebPlatform",
                    "https://schema.org/MobileWebPlatform",
                ],
            },
        },
        "address": {
            "@type": "PostalAddress",
            "streetAddress": business.get("street", "915 Main Street"),
            "addressLocality": business.get("city", "Safety Harbor"),
            "addressRegion": business.get("state", "FL"),
            "postalCode": business.get("zip", "34695"),
            "addressCountry": "US",
        },
        "geo": {
            "@type": "GeoCoordinates",
            "latitude": business.get("geo", {}).get("lat", 27.990934),
            "longitude": business.get("geo", {}).get("lng", -82.696838),
        },
        "hasMap": links.get(
            "googleMaps",
            (
                "https://www.google.com/maps/search/?api=1&query="
                "Whistle+Stop+Grill+Bar+915+Main+Street+Safety+Harbor+FL"
            ),
        ),
        "sameAs": [
            social.get("facebook", "https://www.facebook.com/Whistlestopgrillandbar915"),
            social.get("instagram", "https://www.instagram.com/whistlestop_grill/"),
        ],
        "contactPoint": {
            "@type": "ContactPoint",
            "telephone": business.get("phone", PHONE),
            "email": business.get("email", EMAIL),
            "contactType": "customer service",
            "areaServed": "US-FL",
            "availableLanguage": "en-US",
        },
        "openingHoursSpecification": [
            {
                "@type": "OpeningHoursSpecification",
                "dayOfWeek": ["Monday", "Tuesday", "Wednesday", "Thursday", "Sunday"],
                "opens": hours.get("weekday", {}).get("opens", "11:00"),
                "closes": hours.get("weekday", {}).get("closes", "21:00"),
            },
            {
                "@type": "OpeningHoursSpecification",
                "dayOfWeek": ["Friday", "Saturday"],
                "opens": hours.get("weekend", {}).get("opens", "11:00"),
                "closes": hours.get("weekend", {}).get("closes", "22:00"),
            },
        ],
        # No aggregateRating: Google's review-snippet rules say not to mark up ratings
        # aggregated from other sites (these come from Google Maps), and a business's
        # own pages are ineligible for review stars anyway.
        "amenityFeature": [
            {"@type": "LocationFeatureSpecification", "name": "Dog-friendly patio", "value": True},
            {"@type": "LocationFeatureSpecification", "name": "Live music", "value": True},
            {"@type": "LocationFeatureSpecification", "name": "Open-air dining", "value": True},
        ],
    }


def website_schema() -> dict[str, Any]:
    return {
        "@type": "WebSite",
        "@id": WEBSITE_ID,
        "name": "Whistle Stop Grill & Bar",
        "url": BASE_URL,
        "publisher": {"@id": RESTAURANT_ID},
        "inLanguage": "en-US",
    }


def event_location_schema() -> dict[str, Any]:
    """Standalone Place for events — do not reuse RESTAURANT_ID here.

    Linking event location to the Restaurant node makes Google merge conflicting
    Organization/Restaurant/Place types into one item.
    """
    return {
        "@type": "Place",
        "name": "Whistle Stop Grill & Bar",
        "address": {
            "@type": "PostalAddress",
            "streetAddress": "915 Main Street",
            "addressLocality": "Safety Harbor",
            "addressRegion": "FL",
            "postalCode": "34695",
            "addressCountry": "US",
        },
    }


def breadcrumb(page: str, label: str | None = None) -> dict[str, Any]:
    items = [
        {
            "@type": "ListItem",
            "position": 1,
            "name": "Home",
            "item": BASE_URL,
        }
    ]
    if page:
        items.append(
            {
                "@type": "ListItem",
                "position": 2,
                "name": label or page.removesuffix(".html").title(),
                "item": abs_url(page),
            }
        )
    return {
        "@type": "BreadcrumbList",
        "@id": f"{abs_url(page) if page else BASE_URL}#breadcrumb",
        "itemListElement": items,
    }


def offer_for_event(url: str, valid_from: str) -> dict[str, Any]:
    """Free-admission events: omit price (Google requires positive values)."""
    return {
        "@type": "Offer",
        "url": url,
        "availability": "https://schema.org/InStock",
        "validFrom": valid_from,
    }


def event_schema(event: dict[str, Any]) -> dict[str, Any]:
    title = event["title"]
    event_date = event["date"]
    start = event.get("startTime", "18:30")
    end = event.get("endTime", "21:30")
    slug = re.sub(r"[^a-z0-9]+", "-", title.lower()).strip("-")
    event_url = abs_url(f"events.html#{slug}-{event_date}")
    is_live_music = event.get("category") == "live-music" and "bingo" not in title.lower()
    schema_type = "MusicEvent" if is_live_music else "Event"
    valid_from = f"{event_date[:7]}-01T00:00:00-04:00"

    schema = {
        "@type": schema_type,
        "@id": event_url,
        "url": event_url,
        "name": f"{title} at Whistle Stop Grill & Bar",
        "startDate": f"{event_date}T{start}:00-04:00",
        "endDate": f"{event_date}T{end}:00-04:00",
        "eventStatus": "https://schema.org/EventScheduled",
        "eventAttendanceMode": "https://schema.org/OfflineEventAttendanceMode",
        "location": event_location_schema(),
        "organizer": {"@id": RESTAURANT_ID},
        "image": abs_url("assets/gallery/WSRocker.webp" if is_live_music else "assets/live-music.webp"),
        "description": event.get(
            "note",
            "Live event at Whistle Stop Grill & Bar in downtown Safety Harbor.",
        ),
        "isAccessibleForFree": True,
        "offers": offer_for_event(abs_url("events.html"), valid_from),
    }
    if is_live_music:
        schema["performer"] = {"@type": "Person", "name": title}
    else:
        schema["performer"] = {"@type": "PerformingGroup", "name": title}
    return schema


def upcoming_event_schemas(limit: int | None = 3) -> list[dict[str, Any]]:
    events = read_json(SITE / "data" / "events.json").get("performances", [])
    today = date.today().isoformat()
    upcoming = sorted(
        [event for event in events if event.get("date", "") >= today],
        key=lambda event: (event.get("date", ""), event.get("startTime", "")),
    )
    selected = upcoming if limit is None else upcoming[:limit]
    return [event_schema(event) for event in selected]


def event_item_list(
    events: list[dict[str, Any]],
    *,
    schema_id: str = f"{BASE_URL}#upcoming-events",
    name: str = "Upcoming Whistle Stop events",
) -> dict[str, Any]:
    """Carousel ItemList — link by URL only, never inline full Event objects."""
    return {
        "@type": "ItemList",
        "@id": schema_id,
        "name": name,
        "itemListElement": [
            {
                "@type": "ListItem",
                "position": i,
                "name": event["name"],
                "url": event["url"],
            }
            for i, event in enumerate(events, 1)
        ],
    }


def parse_price(price: str) -> dict[str, str] | None:
    match = re.search(r"\$([0-9]+(?:\.[0-9]{1,2})?)", price or "")
    if not match:
        return None
    return {"@type": "Offer", "price": match.group(1), "priceCurrency": "USD"}


def menu_schema() -> dict[str, Any]:
    data = read_json(SITE / "data" / "menus.json")
    sections = []
    for menu in data.get("menus", []):
        for category in menu.get("categories", []):
            items = []
            for item in category.get("items", []):
                menu_item = {
                    "@type": "MenuItem",
                    "name": item["name"],
                }
                if item.get("desc"):
                    menu_item["description"] = item["desc"]
                img_path = item.get("fullImage") or item.get("image")
                if img_path:
                    menu_item["image"] = abs_url(img_path)
                offer = parse_price(item.get("price", ""))
                if offer:
                    menu_item["offers"] = offer
                items.append(menu_item)
            sections.append(
                {
                    "@type": "MenuSection",
                    "name": category["name"],
                    "url": abs_url(f"menu.html#{category['id']}"),
                    "hasMenuItem": items,
                }
            )
    return {
        "@type": "Menu",
        "@id": abs_url("menu.html#menu"),
        "name": "Whistle Stop Grill & Bar Menu",
        "url": abs_url("menu.html"),
        "provider": {"@id": RESTAURANT_ID},
        "hasMenuSection": sections,
    }


def faq_schema() -> dict[str, Any]:
    site = load_site()
    faq_items = site.get("homepage", {}).get("faq", [])
    return {
        "@type": "FAQPage",
        "@id": f"{BASE_URL}#faq",
        "mainEntity": [
            {
                "@type": "Question",
                "name": item["q"],
                "acceptedAnswer": {"@type": "Answer", "text": item["a"]},
            }
            for item in faq_items
        ],
    }


def webpage(
    page: str,
    name: str,
    description: str,
    page_type: str = "WebPage",
    *,
    image: str | None = None,
    main_entity: str | None = None,
) -> dict[str, Any]:
    url = BASE_URL if not page else abs_url(page)
    schema: dict[str, Any] = {
        "@type": page_type,
        "@id": f"{url}#webpage",
        "url": url,
        "name": name,
        "description": description,
        "isPartOf": {"@id": WEBSITE_ID},
        "publisher": {"@id": RESTAURANT_ID},
        "about": {"@id": RESTAURANT_ID},
        "inLanguage": "en-US",
    }
    if image:
        schema["primaryImageOfPage"] = {"@type": "ImageObject", "url": abs_url(image)}
    if main_entity:
        schema["mainEntity"] = {"@id": main_entity}
    return schema


def happy_hour_offer_catalog() -> dict[str, Any]:
    return {
        "@type": "OfferCatalog",
        "@id": abs_url("happy-hour.html#happy-hour-offers"),
        "name": "Whistle Stop Grill & Bar Happy Hour Specials",
        "url": abs_url("happy-hour.html"),
        "provider": {"@id": RESTAURANT_ID},
        "itemListElement": [
            {
                "@type": "Offer",
                "name": "Daily Happy Hour",
                "description": "Happy hour from 4 PM to 7 PM daily with drink specials on Main Street.",
                "availability": "https://schema.org/InStock",
                "url": abs_url("happy-hour.html"),
            },
            {
                "@type": "Offer",
                "name": "Tuesday Happy Hour",
                "description": "Tuesday happy hour runs from 4 PM to close.",
                "availability": "https://schema.org/InStock",
                "url": abs_url("happy-hour.html"),
            },
            {
                "@type": "Offer",
                "name": "Martini Monday and Taco Night",
                "description": "Half-off martinis and taco specials on Monday evenings.",
                "availability": "https://schema.org/InStock",
                "url": abs_url("happy-hour.html"),
            },
        ],
    }


def order_options_schema() -> dict[str, Any]:
    site = load_site()
    links = site.get("links", {})
    channels = ordering_channels(site)
    entries: list[tuple[str, str]] = []
    if channels["toastPickup"]:
        entries.append(
            ("Order direct for pickup", links.get("toastCheckout") or ORDER_URL)
        )
    else:
        entries.append(("Call-in takeout pickup", abs_url("order.html")))
        entries.append(("Browse live menu", abs_url("menu.html")))
    if channels["uberEats"] and links.get("uberEats"):
        entries.append(("Uber Eats delivery", links["uberEats"]))
    if channels["doorDash"] and links.get("doorDash"):
        entries.append(("DoorDash delivery", links["doorDash"]))
    entries.append(("Whistle Stop gift cards", abs_url("gift-cards.html")))
    entries.append(
        (
            "Instant eGift cards",
            links.get(
                "giftCardCheckout",
                "https://order.toasttab.com/egiftcards/whistle-stop-grill-bar-915-main-street",
            ),
        )
    )
    return {
        "@type": "ItemList",
        "@id": abs_url("order.html#order-options"),
        "name": "Whistle Stop Grill & Bar ordering options",
        "itemListElement": [
            {
                "@type": "ListItem",
                "position": idx,
                "name": name,
                "url": url,
            }
            for idx, (name, url) in enumerate(entries, 1)
        ],
    }


def private_events_service_schema() -> dict[str, Any]:
    return {
        "@type": "Service",
        "@id": abs_url("private-events.html#private-events-service"),
        "name": "Private Events and Group Dining at Whistle Stop Grill & Bar",
        "serviceType": "Private dining, group dining, and casual event hosting",
        "description": (
            "Private parties, group dining, and casual celebrations with indoor and "
            "patio seating, full bar service, and downtown Safety Harbor atmosphere."
        ),
        "provider": {"@id": RESTAURANT_ID},
        "areaServed": {
            "@type": "City",
            "name": "Safety Harbor",
            "addressRegion": "FL",
            "addressCountry": "US",
        },
        "url": abs_url("private-events.html"),
        "offers": {
            "@type": "Offer",
            "url": abs_url("private-events.html"),
            "availability": "https://schema.org/InStock",
        },
    }


def page_graph(
    page: str,
    name: str,
    description: str,
    *,
    label: str | None = None,
    page_type: str = "WebPage",
    image: str | None = None,
    main_entity: str | None = None,
    extra: list[dict[str, Any]] | None = None,
) -> list[dict[str, Any]]:
    return [
        website_schema(),
        restaurant_schema(),
        webpage(
            page,
            name,
            description,
            page_type,
            image=image,
            main_entity=main_entity,
        ),
        breadcrumb(page, label),
        *(extra or []),
    ]


def main() -> None:
    homepage_events = upcoming_event_schemas(limit=3)
    all_events = upcoming_event_schemas(limit=None)
    homepage_extras: list[dict[str, Any]] = [faq_schema()]
    if homepage_events:
        homepage_extras.append(event_item_list(homepage_events))
    event_extras: list[dict[str, Any]] = []
    if all_events:
        event_extras = [
            event_item_list(
                all_events,
                schema_id=abs_url("events.html#event-list"),
                name="Whistle Stop Grill & Bar events calendar",
            ),
            *all_events,
        ]

    write_jsonld(
        SITE / "index.html",
        page_graph(
            "",
            "Whistle Stop Grill & Bar | Safety Harbor, FL",
            "Safety Harbor's landmark grill and bar since 1995.",
            image="assets/gallery/WSSunset.webp",
            main_entity=RESTAURANT_ID,
            extra=homepage_extras,
        ),
    )
    write_jsonld(
        SITE / "events.html",
        page_graph(
            "events.html",
            "Events Calendar | Whistle Stop Grill & Bar",
            "Weekly happenings, live music, cornhole, book club, and ukulele jam at Whistle Stop Grill & Bar.",
            label="Events",
            image="assets/gallery/WSRocker.webp",
            extra=event_extras,
        ),
    )
    write_jsonld(
        SITE / "menu.html",
        page_graph(
            "menu.html",
            "Menu | Whistle Stop Grill & Bar",
            "Main menu, seasonal specials, and full bar at Whistle Stop Grill & Bar.",
            label="Menu",
            image="assets/gallery/WSFood.webp",
            main_entity=abs_url("menu.html#menu"),
            extra=[menu_schema()],
        ),
    )
    write_jsonld(
        SITE / "contact.html",
        page_graph(
            "contact.html",
            "Visit Whistle Stop | Directions & Hours",
            "Find Whistle Stop Grill & Bar at 915 Main Street in downtown Safety Harbor, FL.",
            label="Visit",
            page_type="ContactPage",
            image="assets/gallery/WSGoodTimes.webp",
            main_entity=RESTAURANT_ID,
        ),
    )
    write_jsonld(
        SITE / "order.html",
        page_graph(
            "order.html",
            "Order Online | Whistle Stop Grill & Bar",
            "Call ahead for Main Street pickup at Whistle Stop Grill & Bar — Toast Online Ordering, DoorDash, and Uber Eats are launching soon. Gift cards available.",
            label="Order",
            image="assets/gallery/WSFood.webp",
            main_entity=abs_url("order.html#order-options"),
            extra=[order_options_schema()],
        ),
    )
    write_jsonld(
        SITE / "happy-hour.html",
        page_graph(
            "happy-hour.html",
            "Happy Hour Safety Harbor | Whistle Stop Grill & Bar",
            "Happy hour in Safety Harbor with craft cocktails, Hip Sips, 18 taps, and open-air patio seating.",
            label="Happy Hour",
            image="assets/gallery/WSDrinks.webp",
            main_entity=abs_url("happy-hour.html#happy-hour-offers"),
            extra=[happy_hour_offer_catalog()],
        ),
    )
    write_jsonld(
        SITE / "private-events.html",
        page_graph(
            "private-events.html",
            "Private Events | Whistle Stop Grill & Bar",
            "Private parties, group dining, and casual event space at Whistle Stop Grill & Bar in Safety Harbor.",
            label="Private Events",
            image="assets/gallery/WSLounge.webp",
            main_entity=abs_url("private-events.html#private-events-service"),
            extra=[private_events_service_schema()],
        ),
    )
    write_jsonld(
        SITE / "about.html",
        page_graph(
            "about.html",
            "Our Story | Whistle Stop Grill & Bar",
            "The story of Whistle Stop Grill & Bar, a Safety Harbor landmark since 1995.",
            label="Our Story",
            page_type="AboutPage",
            image="assets/original-whistle-stop.webp",
            main_entity=RESTAURANT_ID,
        ),
    )

    visibility_pages = [
        (
            "index.html",
            BASE_URL,
            "Whistle Stop Grill & Bar | Safety Harbor, FL",
            "Safety Harbor's landmark grill and bar since 1995, with live music, happy hour, a dog-friendly patio, and open-air dining on Main Street.",
            "assets/gallery/WSSunset.webp",
        ),
        (
            "menu.html",
            abs_url("menu.html"),
            "Menu | Whistle Stop Grill & Bar",
            "Explore Whistle Stop's main menu, seasonal specials, fried green tomatoes, burgers, seafood, cocktails, and 18 taps in Safety Harbor.",
            "assets/gallery/WSFood.webp",
        ),
        (
            "events.html",
            abs_url("events.html"),
            "Events Calendar | Whistle Stop Grill & Bar",
            "See live music and recurring community events at Whistle Stop Grill & Bar in downtown Safety Harbor.",
            "assets/gallery/WSRocker.webp",
        ),
        (
            "order.html",
            abs_url("order.html"),
            "Order Online | Whistle Stop Grill & Bar",
            "Call ahead for Main Street pickup at Whistle Stop Grill & Bar — Toast Online Ordering, DoorDash, and Uber Eats are launching soon. Gift cards available.",
            "assets/gallery/WSFood.webp",
        ),
        (
            "happy-hour.html",
            abs_url("happy-hour.html"),
            "Happy Hour Safety Harbor | Whistle Stop Grill & Bar",
            "Happy hour in Safety Harbor with craft cocktails, Hip Sips, 18 taps, and open-air patio seating.",
            "assets/gallery/WSDrinks.webp",
        ),
        (
            "private-events.html",
            abs_url("private-events.html"),
            "Private Events | Whistle Stop Grill & Bar",
            "Plan a private party, group dinner, or casual celebration at Whistle Stop Grill & Bar in Safety Harbor.",
            "assets/gallery/WSLounge.webp",
        ),
        (
            "about.html",
            abs_url("about.html"),
            "Our Story | Whistle Stop Grill & Bar",
            "Learn how Whistle Stop became a Safety Harbor landmark for open-air dining, live music, and Old Florida charm.",
            "assets/original-whistle-stop.webp",
        ),
        (
            "contact.html",
            abs_url("contact.html"),
            "Visit Whistle Stop | Directions & Hours",
            "Find Whistle Stop Grill & Bar at 915 Main Street in downtown Safety Harbor, Florida.",
            "assets/gallery/WSGoodTimes.webp",
        ),
    ]
    for filename, page_url, title, description, image in visibility_pages:
        write_visibility_meta(
            SITE / filename,
            page_url=page_url,
            title=title,
            description=description,
            image=image,
        )

    print("Updated production-domain schema and visibility metadata on all public pages.")


if __name__ == "__main__":
    main()
