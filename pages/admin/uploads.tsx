import { NextPage } from "next";
import AdminLayout from "@/@modules/admin/AdminLayout";
import UploadsView from "@/@modules/admin/UploadsView";

const Page: NextPage = () => (
  <AdminLayout title="Upload for a student">
    <UploadsView />
  </AdminLayout>
);

export default Page;
