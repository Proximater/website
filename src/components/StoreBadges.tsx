// App Store and Google Play badges (hero, pricing card and footer).
//
// Which version of each badge the page shows is chosen by the imports below:
//   ./StoreBadgesLive    - the app is in that store: the badge links to the listing
//   ./StoreBadgesNotLive - the app is out of that store: the same badge, no link
//
// Google Play doesn't have the app yet (the new developer account has no listing), so the
// Play badge is hidden and the copy mentions only iOS. When the Play listing is public:
//   1. set SHOW_GOOGLE_PLAY to true and import GooglePlayBadge from ./StoreBadgesLive
//   2. put Android back in the copy, in every language: meta.ogDescription, hero.availability,
//      features.platforms, reviews.intro, faq.download.answer and footer.platforms, plus
//      og:description in index.html
import { AppStoreBadge } from "./StoreBadgesLive";
import { GooglePlayBadge } from "./StoreBadgesNotLive";

const SHOW_GOOGLE_PLAY = false;

export type BadgeProps = { imgClass?: string; trailingSpace?: boolean };

/** Badges side by side (hero). The spacing reproduces the old markup's " &nbsp; &nbsp; ",
 *  whose first space fell inside the App Store link. */
export function StoreBadgesInline() {
  return (
    <div>
      <AppStoreBadge trailingSpace={SHOW_GOOGLE_PLAY} />
      {SHOW_GOOGLE_PLAY && (
        <>
          {"    "}
          <GooglePlayBadge />
        </>
      )}
    </div>
  );
}

/** Badges stacked (pricing card and footer). */
export function StoreBadgesStacked({ className }: { className: string }) {
  return (
    <div className={className}>
      <AppStoreBadge imgClass="appstore-original" />
      {SHOW_GOOGLE_PLAY && (
        <>
          <br />
          <br />
          <GooglePlayBadge imgClass="googleplay-original" />
        </>
      )}
    </div>
  );
}
