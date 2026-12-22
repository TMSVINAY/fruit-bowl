import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  poweredByHeader: false,
  serverExternalPackages: ['exceljs', 'nodemailer', '@prisma/client', 'amqplib'],
  allowedDevOrigins: ['172.17.14.61', '172.17.16.85', '172.17.16.104', '127.0.0.1', 'localhost'],
};

export default nextConfig;
