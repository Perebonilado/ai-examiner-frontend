import AppHead, { DEFAULT_DESCRIPTION, SITE_NAME, SITE_URL } from "@/@shared/components/AppHead";
import { useEffect, useState } from "react";
import Cookies from "js-cookie";
import cn from "classnames";
import { accessToken } from "@/constants";
import { useRouter } from "next/router";
import { quicksand } from "@/@shared/components/site/fonts";
import { siteFontClass, sitePalette } from "@/@shared/components/site/siteTheme";
import SiteHeader from "@/@shared/components/site/SiteHeader";
import HomeHero from "@/@modules/home/redesign/HomeHero";
import HomeTour from "@/@modules/home/redesign/HomeTour";
import SmartTests from "@/@modules/home/redesign/SmartTests";
import StudyTools from "@/@modules/home/redesign/StudyTools";
import HomeReviews from "@/@modules/home/redesign/HomeReviews";
import HomeFaq from "@/@modules/home/redesign/HomeFaq";
import HomeClose from "@/@modules/home/redesign/HomeClose";

/** Tells search engines who runs the site and how to reach them (shown in Google's knowledge panel). */
const STRUCTURED_DATA = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "Organization",
      "@id": `${SITE_URL}/#organization`,
      name: SITE_NAME,
      url: `${SITE_URL}/`,
      logo: `${SITE_URL}/icons/icon-512x512.png`,
      email: "aiexaminerapp@gmail.com",
      sameAs: ["https://www.instagram.com/aiexaminerapp/"],
      contactPoint: [
        {
          "@type": "ContactPoint",
          contactType: "customer support",
          email: "aiexaminerapp@gmail.com",
          telephone: "+2348106879478",
        },
      ],
    },
    {
      "@type": "WebSite",
      "@id": `${SITE_URL}/#website`,
      name: SITE_NAME,
      url: `${SITE_URL}/`,
      publisher: { "@id": `${SITE_URL}/#organization` },
    },
    {
      "@type": "WebApplication",
      name: SITE_NAME,
      url: `${SITE_URL}/`,
      description: DEFAULT_DESCRIPTION,
      applicationCategory: "EducationalApplication",
      operatingSystem: "Web",
      publisher: { "@id": `${SITE_URL}/#organization` },
    },
  ],
};

export default function Home() {
  const [userIsLoggedIn, setUserIsLoggedIn] = useState(false);

  const router = useRouter();

  useEffect(() => {
    handleRouteUserOnAuthenticated();
  }, []);

  useEffect(() => {
    if (userIsLoggedIn) {
      router.push("/new-document");
    }
  }, [userIsLoggedIn]);

  const handleRouteUserOnAuthenticated = () => {
    const token = Cookies.get(accessToken);

    if (token) {
      setUserIsLoggedIn(true);
    } else {
      setUserIsLoggedIn(false);
    }
  };

  return (
    <>
      <AppHead>
        <script
          key="structured-data"
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(STRUCTURED_DATA) }}
        />
      </AppHead>
      <div
        style={sitePalette}
        className={cn(
          siteFontClass,
          quicksand.variable,
          "min-h-screen bg-white text-[var(--hk)] [&_::selection]:bg-[var(--hcream)]"
        )}
      >
        <SiteHeader />
        <main>
          <HomeHero />
          <HomeTour />
          <SmartTests />
          <StudyTools />
          <HomeReviews />
          <HomeFaq />
        </main>
        <HomeClose />
      </div>
    </>
  );
}
