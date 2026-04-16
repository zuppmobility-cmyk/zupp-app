# Zupp - App de Mobilidade

## Overview
Zupp is a mobility application, similar to Uber, designed for the Brazilian market. It features a React + TypeScript frontend and an Express + PostgreSQL backend, serving three intelligent panels: Passenger, Driver, and Administrator. The project aims to capture a significant share of the ride-hailing market in Brazil by offering a robust, feature-rich platform with advanced functionalities like dynamic pricing, sophisticated driver management, and an intelligent administrative control center.

Key capabilities include:
- **PWA Mobile Apps**: Dedicated Progressive Web Apps for Passengers and Drivers, installable on both iOS and Android.
- **Intelligent Operations Panel**: A real-time administrative dashboard with smart alerts, quick actions, and comprehensive monitoring.
- **Dynamic Pricing & Service Zones**: Advanced mechanisms for managing pricing, promotions, and geographical service areas.
- **Driver Subscription & Referral Programs**: Structured plans for drivers and an intelligent credit/bonus system to encourage user growth and retention.
- **Enterprise Advertising**: A platform for businesses to advertise within the app.
- **Robust Infrastructure**: Designed with cloud-native principles, leveraging Redis for real-time location, SQS for ride queuing, and S3 for document storage, ensuring scalability and reliability.

## User Preferences
- UI in Brazilian Portuguese (default), with support for English.
- The project prioritizes accessibility features such as language toggling, adjustable font sizes (normal/large/extra-large), and high-contrast CSS overrides.
- Development should adhere to LGPD (Brazilian General Data Protection Law) compliance, including privacy policies, Article 18 rights, and data download/deletion functionalities (frontend-only).
- Support features like a bilingual FAQ, emergency contacts (190/192), and a contact form (frontend-only) are essential.

## System Architecture

**Frontend**:
- **Technology Stack**: React, TypeScript, Tailwind CSS, shadcn/ui, wouter (routing), TanStack Query v5, Leaflet (maps).
- **UI/UX**: Mobile-first design for PWA apps with bottom navigation. Admin panel features real-time dashboards with auto-refresh and intelligent alerts.
- **Accessibility**: Implemented via `AccessibilityProvider` for language, font size, and contrast settings, persisted in `localStorage`.
- **Maps**: Uses Leaflet for GPS-based features, including real-time tracking and service zone visualization.
- **PWA Capabilities**: Both Passenger and Driver apps are designed as PWAs for seamless installation and user experience on mobile devices.

**Backend**:
- **Technology Stack**: Express.js, Drizzle ORM, PostgreSQL.
- **Database**: PostgreSQL (Replit built-in, with plans for RDS in production).
- **Authentication**: JWT-based authentication with email/password login and demo credentials. Tokens are valid for 7 days.
- **API Design**: RESTful API with clear endpoints for user, driver, ride, and administrative operations. Role-based access control is enforced.
- **Real-time Communication**: Utilizes WebSockets for real-time ride status updates.
- **Pricing Model**: Dynamic pricing calculated based on base fare, distance, duration, vehicle type multipliers, and platform fees. Configurable via admin settings.
- **Service Zones**: Geographical perimeters managed by administrators, enforcing ride availability within defined areas using Haversine distance calculation. Requires an `ADMIN_ZONE_CODE` for modifications.
- **Credit and Bonus System**: Intelligent system for managing welcome bonuses, referral credits, and promotional offers with anti-fraud measures.
- **Referral Program**: Allows users to earn bonuses by referring new users, with specific rules for credit unlocking.
- **Advertisements**: Functionality for businesses to create and manage advertisements within the app, with different pricing plans.
- **Turbo Mode (Dynamic Pricing)**: Automated dynamic pricing rules based on time, day, region, and real-time driver/ride density, including surge pricing.

**Core Features Implemented**:
- **Passenger PWA**: Ride requests, real-time GPS tracking, payment selection (Cash, Card, PIX), ride history, negotiation tab (inspired by 99 app), SOS emergency, saved addresses, LGPD compliance.
- **Driver PWA**: GPS broadcasting, online/offline toggle, ride acceptance/rejection, earnings breakdown, document approval workflow.
- **Admin Panel**: Centralized operations dashboard, real-time ride monitoring, driver management (approval, financials), service zone configuration, pricing settings, revenue reports, subscription management, ad management, and infrastructure monitoring.
- **System-wide**: Multi-language support (PT/EN), accessibility features, robust error handling, and security considerations (e.g., password hashing, JWT).

## External Dependencies

- **PostgreSQL**: Primary database for all application data.
- **Redis**: Used for real-time driver location caching with a 30-second TTL. (In production: AWS ElastiCache for Redis).
- **AWS SQS**: Message queue for processing ride requests, ensuring reliability and scalability. (In production: Amazon SQS FIFO). Requires `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_REGION`, `SQS_QUEUE_URL`.
- **AWS S3**: Storage for driver documents (CNH, CRLV, selfie) and advertisement media (images, videos). Supports presigned URLs for direct browser uploads. (In production: Amazon S3). Requires `AWS_S3_BUCKET`, `AWS_REGION`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`.
- **Leaflet**: JavaScript library for interactive maps.
- **bcrypt**: For password hashing.
- **jsonwebtoken**: For generating and verifying JWTs.
- **multer**: Middleware for handling `multipart/form-data`, used for file uploads.
- **ws**: WebSocket library for real-time communication.
- **Tailwind CSS**: Utility-first CSS framework for styling.
- **shadcn/ui**: Component library for UI elements.
- **TanStack Query**: Data fetching and caching library.