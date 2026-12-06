# hOn Cards

Animated Lovelace cards for the [gvigroux/hon](https://github.com/gvigroux/hon) Home Assistant integration.

| Card | For | Animations |
|---|---|---|
| `custom:hon-washer-card` | Washing machines, washer-dryers | The drum rocks while washing and spins at the real rpm while spinning, with motion blur and the body shaking. Water sloshes and drains between phases. Bubbles rise in wash/rinse, heat rises while drying, steam shows on steam/refresh programs. A progress ring circles the door and sparkles appear when done. |
| `custom:hon-dishwasher-card` | Dishwashers | The spray arms twirl and water jets shoot upward. Mist fills the tub, which turns warm with rising steam while drying. A progress bar fills on the door, a "floor light" glows while running, and sparkles appear when done. |

Both cards show the status badge, program, remaining time with "Done at HH:MM", the phase, a progress bar, and stat chips (temperature, rpm, weight, water, energy). They also show alerts: error codes, door open, salt, rinse aid and low detergent. They follow your HA theme (light/dark), pause their animations when the machine is paused, and respect `prefers-reduced-motion`. Tap the card or a chip to open the entity's more-info dialog.

## Install

**HACS (custom repository):** push this folder to a GitHub repo. In HACS, go to ⋮ → Custom repositories, add the repo with type **Dashboard**, then install it.

**Manual:** copy `hon-cards.js` to `/config/www/hon-cards.js`. Then go to Settings → Dashboards → ⋮ → Resources → Add resource, with URL `/local/hon-cards.js` and type *JavaScript module*. Hard-refresh the browser.

## Configure

```yaml
type: custom:hon-washer-card
prefix: washing_machine        # optional, auto-detected if omitted
name: Laundry                  # optional
```

```yaml
type: custom:hon-dishwasher-card
prefix: dish_washer
```

`prefix` is the part of your appliance's entity ids between `sensor.` and `_mode`. hOn names entities `<nickname> <sensor name>`, so an appliance nicknamed "Washing Machine" gives `sensor.washing_machine_mode`, `sensor.washing_machine_remaining_time`, and so on.

| Option | Default | Description |
|---|---|---|
| `prefix` | auto | Entity prefix (see above) |
| `name` | from the Mode sensor | Card title |
| `show_stats` | `true` | Show the stat chips |
| `accent_color` | `#29b6f6` | Running/water color (any CSS color) |
| `entities` | — | Override individual entity ids (see below) |

If you renamed some entities, override them one by one:

```yaml
type: custom:hon-washer-card
prefix: washing_machine
entities:
  remaining: sensor.laundry_time_left
  door: binary_sensor.laundry_door
```

Keys: `mode`, `program`, `phase`, `remaining`, `duration`, `end`, `delay`, `temp`, `spin`, `water`, `energy`, `weight`, `detergent`, `error`, `power`, `door`, `door_lock`, `paused`, `salt`, `rinse_aid`.

## Notes

- The hOn integration only exposes raw codes. The cards map them using the integration's own translation tables: Mode `0–9` and Program phase `0–27`.
- The dishwasher has no phase sensor, so its animation stage (fill → wash → rinse → dry) is estimated from progress. The text only says "Running".
- `salt` / `rinse_aid` binary sensors are treated as "needs refill" when **on**.
- The integration has no start/pause buttons, so the cards display status only.

## Demo

Open `demo.html` in a browser to try every state with mock data, including auto-play and dark mode. It is self-contained (the card code is inlined). After changing `hon-cards.js`, regenerate it with `python3 build-demo.py`, which uses `demo.template.html` as its template.
