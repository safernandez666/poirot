# Alternative Dashboard for Poirot DSPM

An experimental alternative UI for the Poirot Data Security Posture Management platform.

## Features

- **Command Center Design**: Modern cyber-security aesthetic with dark theme and neon accents
- **Risk Gauge**: Visual speedometer for risk score with animated needle
- **Alert Cards**: Rich card-based alert display instead of tables
- **Source Heatmap**: Visual heatmap showing alert density by source
- **Live Scan Monitor**: Real-time scan progress with SSE events
- **Animated UI**: Smooth transitions powered by Framer Motion
- **Responsive**: Works on desktop and tablet sizes

## Tech Stack

- Next.js 14
- React 18
- TypeScript
- Tailwind CSS
- Framer Motion
- Recharts
- Lucide Icons

## Getting Started

### Prerequisites

- Node.js 18+
- The main Poirot DSPM project running (for API access)

### Installation

```bash
cd /Users/santiago/Proyects/alternative-dashboard
npm install
```

### Development

```bash
npm run dev
```

This will start the dev server on port 3001. The main API is proxied from `http://localhost:5000`.

Make sure the main Poirot project is running:

```bash
cd /Users/santiago/Documents/dsmp
docker compose up
```

### Build

```bash
npm run build
npm start
```

## Differences from Original Dashboard

| Feature | Original | Alternative |
|---------|----------|-------------|
| Design | Clean, professional | Cyber/Security aesthetic |
| Risk Score | Numeric display | Animated gauge |
| Alerts | Table view | Card grid with rich visuals |
| Sidebar | Fixed width | Collapsible |
| Theme | Light/Dark | Dark only (cyber) |
| Animations | Minimal | Rich (Framer Motion) |
| Colors | Neutral | Neon accents (cyan) |

## API Integration

The alternative dashboard uses the same API endpoints as the original:

- `GET /api/stats` - Dashboard statistics
- `GET /api/alerts` - Alert list
- `GET /api/scanner/status` - Scan status
- `GET /api/scanner/stream` - Live scan events (SSE)
- `GET /api/config/sources` - Data sources
- `GET /api/thehive/cases` - TheHive cases

## Project Structure

```
src/
├── app/              # Next.js pages
├── components/       # React components
│   └── ui/          # UI primitives
├── hooks/           # Custom React hooks
├── lib/             # Utilities
└── types/           # TypeScript types
```

## Notes

- This is a **test/development** project
- Not all features from the original dashboard are implemented
- Some features are mocked or simplified
- Do not commit this to the main repository

## License

Same as Poirot DSPM project
