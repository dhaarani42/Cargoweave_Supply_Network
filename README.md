# CARGOWEAVE: THE SUPPLY NETWORK

A self-contained, two-level Canvas logistics puzzle. Factories produce cargo over time; connected routes carry packages to warehouses, where only the requested resource counts toward the order.

## Run locally

Open `index.html` in a current desktop browser. No build step, server, dependencies, or network connection is required.

## Controls

- **Mouse drag:** connect a factory to a warehouse.
- **Click a factory, then click a warehouse:** connect the pair.
- **Click a route, then choose Remove Selected Line**, or right-click it, to disconnect.
- **Level two setup:** create five valid links while the clock is paused; the shift auto-starts after a short countdown, or press Start Shift immediately.
- **R:** restart the current level.
- **P** or **Esc:** pause/resume.
- Use the HUD buttons to restart or toggle sound.

## Levels

1. **The First Network** teaches matching resource routes with two factories and two depots.
2. **The Shifting Network** gives each depot a two-resource manifest. Set up five routes with the shift clock paused. When Central Hub fills its steel quota, remove that line and connect Ironclad to North Depot to complete the final order. Quota-full routes pause safely, and timed closures briefly interrupt freight.

Each active route uses one network-capacity slot. A mismatch consumes a disruption, and six disruptions or an expired shift ends the run. Closing an interrupted route pauses cargo safely; it continues when the line reopens.
