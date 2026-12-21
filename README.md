# MacauGuide AI

An AI-powered information platform for Macau residents and visitors.

## Technology Stack

- WeChat Mini Program
- JavaScript
- Node.js
- CloudBase
- PostgreSQL
- LLM API

## Current Features

- Tourist and resident modes
- Local demo place list and detail pages
- Dedicated search results page
- Keyword, category, and area filtering
- Result count, reset filters, and empty state

> The current place records are prototype data. They are not presented as verified official information.

## Data Foundation

- PostgreSQL schema: `database/schema.sql`
- Initial category seed: `database/seed-categories.sql`
- Data model and source-verification rules: `docs/data-model.md`

## Backend Foundation

- Initial CloudBase PostgreSQL read function: `cloudfunctions/getPlaces/`
- CloudBase setup and connection notes: `docs/cloudbase-backend.md`

The SQL and function code are prepared for review. They have not yet been deployed to a CloudBase environment or connected to a live database.

## Project Status

Development — frontend prototype, initial data model, and first backend read-function prototype.
