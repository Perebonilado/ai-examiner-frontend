import { NextPage } from "next";
import AdminLayout from "@/@modules/admin/AdminLayout";
import FeaturesView from "@/@modules/admin/FeaturesView";

const Page: NextPage = () => (
  <AdminLayout title="Features">
    <FeaturesView />
  </AdminLayout>
);

export default Page;
