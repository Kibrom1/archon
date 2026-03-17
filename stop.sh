#!/bin/bash
echo "🛑 Stopping Archon services..."
pkill -f tsx
pkill -f vite
echo "✅ Services stopped."
