import { env } from "../../config/env";

const demoProfiles = {
  "admin@acme.local": {
    name: "Quản trị hệ thống",
    role: "Admin",
    purpose: "Cấu hình hệ thống, người dùng và luồng xử lý",
  },
  "manager@acme.local": {
    name: "Trưởng phòng",
    role: "Manager",
    purpose: "Tạo yêu cầu, phê duyệt và theo dõi luồng",
  },
  "staff.it@acme.local": {
    name: "Nhân viên IT",
    role: "User",
    purpose: "Tạo văn bản và gửi yêu cầu xử lý",
  },
  "legal@acme.local": {
    name: "Pháp chế",
    role: "User",
    purpose: "Kiểm tra và phê duyệt nội dung",
  },
  "finance@acme.local": {
    name: "Tài chính",
    role: "User",
    purpose: "Thử tài khoản tham gia luồng ký",
  },
} as const;

export const getPublicDemoEmails = (): string[] => (
  env.DEMO_PUBLIC_USER_EMAILS
    ?.split(",")
    .map((email) => email.trim().toLowerCase())
    .filter(Boolean)
    ?? []
);

export const isPublicDemoEmail = (email: string): boolean => (
  env.AUTO_INIT_DB === "true"
  && getPublicDemoEmails().includes(email.toLowerCase())
);

export const getPublicDemoAccounts = () => getPublicDemoEmails()
  .map((email) => {
    const profile = demoProfiles[email as keyof typeof demoProfiles];
    if (!profile) return null;
    return { email, ...profile };
  })
  .filter((account): account is NonNullable<typeof account> => account !== null);
