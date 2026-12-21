# DEV-HIRE

DEV-HIRE is a MERN job portal in development. The current build contains a React homepage, job discovery UI, an Express API, MongoDB models, and the product/design documentation.

![Current homepage](homepage-screenshot.jpg)

## Local setup

1. Run `npm install`, `npm --prefix client install`, and `npm --prefix server install`.
2. Copy `server/.env.example` to `server/.env` and configure MongoDB.
3. Run `npm run dev` and open `http://localhost:5173`.

## Status

This is an early foundation. Google OAuth, server-side permissions, application workflows, and the admin panel are not complete. The current API endpoints are prototypes and must not be exposed as a production service.

See [PRD.md](PRD.md), [ERD.md](ERD.md), and [milestones.html](milestones.html) for the intended product and roadmap. Milestone checkboxes remain unchecked until their tasks are complete.
