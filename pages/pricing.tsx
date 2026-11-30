import PlanContainer from "@/@modules/pricing/PlanContainer";
import ReviewsContainer from "@/@modules/pricing/ReviewsContainer";
import PlanContainerV2 from "@/@modules/pricing/v2/PlanContainerV2";
import AppHead from "@/@shared/components/AppHead";
import WebLayout from "@/layouts/WebLayout";
import { NextPage } from "next";
import React from "react";

const Pricing: NextPage = () => {
  return (
    <WebLayout>
      <AppHead
        title="Pricing"
        description="AI Examiner plans and prices. Start free and upgrade anytime for more practice tests, Easy Read pages and AI discussions on your study materials."
      />
      <PlanContainerV2 />
      {/* <PlanContainer /> */}
      <ReviewsContainer />
    </WebLayout>
  );
};

export default Pricing;
