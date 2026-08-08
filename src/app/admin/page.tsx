import type { Metadata } from "next";
import { AdminDashboard } from "@/features/admin/components/admin-dashboard";

export const metadata: Metadata = {
  title: "Admin Dashboard | Northern Silver Taxi Sydney",
  description: "Manage Northern Silver Taxi Sydney bookings and business settings.",
  robots: {
    index: false,
    follow: false,
  },
};

export default function AdminPage() {
  return <AdminDashboard view="home" />;
}
