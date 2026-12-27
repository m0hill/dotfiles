// What can be read from the earbuds and changed on them. Kept free of `hs` so it can be tested outside Hammerspoon.

export const BATTERY_QUERY = 0xc007

export type Option = {
  /** What `read` gives while this option is on */
  value: number
  title: string
  /** The title without the menu around it, when it needs more */
  label?: string
  /** Turns it on */
  payload: number[]
}

export type Control = {
  id: string
  title: string
  symbol: string
  query: { command: number; payload?: number[] }
  read(reply: Uint8Array): number
  /** The command that takes an option's payload */
  change: number
  options: Option[]
}

const noise = (value: number, title: string): Option => ({ value, title, payload: [1, value, 0] })
const equaliser = (value: number, title: string): Option => ({ value, title, payload: [value] })
const bass = (level: number): Option => ({
  value: level,
  title: `Level ${level}`,
  label: `Bass Boost ${level}`,
  payload: [1, level],
})

export const CONTROLS: Control[] = [
  {
    id: "noise",
    title: "Noise Control",
    symbol: "ear",
    query: { command: 0xc01e, payload: [3] },
    read: (reply) => reply[1],
    change: 0xf00f,
    options: [
      noise(1, "Noise Cancelling, Strong"),
      noise(2, "Noise Cancelling, Medium"),
      noise(3, "Noise Cancelling, Weak"),
      noise(4, "Noise Cancelling, Smart"),
      noise(8, "Noise Cancelling, Smart 2"),
      noise(6, "Comfortable"),
      noise(7, "Transparency"),
      noise(5, "Off"),
    ],
  },
  {
    id: "equaliser",
    title: "Equaliser",
    symbol: "slider.vertical.3",
    query: { command: 0xc01f },
    read: (reply) => reply[0],
    change: 0xf010,
    options: [
      equaliser(0, "Balanced"),
      equaliser(1, "More Voice"),
      equaliser(2, "More Treble"),
      equaliser(3, "More Bass"),
      equaliser(4, "Dirac"),
      equaliser(5, "Custom"),
    ],
  },
  {
    id: "bass",
    title: "Bass Boost",
    symbol: "waveform",
    query: { command: 0xc04e },
    read: ([on, level]) => (on === 1 ? level : 0),
    change: 0xf051,
    options: [bass(5), bass(10), { value: 0, title: "Off", label: "Bass Boost Off", payload: [0, 0] }],
  },
]
