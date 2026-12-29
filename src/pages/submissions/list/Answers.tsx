/**
 * The answers to "What does it say now?": one group of radio buttons that all
 * look the same, of which none sends anything.
 */
import { useId } from 'react'

export interface Choice {
  key: string
  text: string
  isOn: boolean
}

export function Answers({
  labelledBy,
  choices,
  autoFocus,
  onChoose,
  onClicked,
}: {
  labelledBy: string
  choices: Choice[]
  autoFocus: boolean
  onChoose: (key: string) => void
  /** Chosen with the mouse, not on the way to another with the arrow keys. */
  onClicked: () => void
}) {
  const name = useId()
  const focused = choices.find(one => one.isOn) ?? choices[0]
  return (
    <div
      role="radiogroup"
      aria-labelledby={labelledBy}
      className="flex flex-wrap items-center gap-1.5"
    >
      {choices.map(({ key, text, isOn }) => (
        <label
          key={key}
          // The room of its bold name, unseen: choosing moves nothing.
          data-text={text}
          onClick={e => {
            // The input clicks too, by itself and with the arrow keys.
            if (!(e.target instanceof HTMLInputElement)) onClicked()
          }}
          className="grid h-8 cursor-default content-center rounded-md bg-neutral px-3 text-ui whitespace-nowrap after:invisible after:h-0 after:font-medium after:content-[attr(data-text)] hover:bg-foreground/15 active:bg-foreground/20 has-[:checked]:bg-selected has-[:checked]:font-medium has-[:checked]:text-selected-text has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-ring"
        >
          <input
            type="radio"
            name={name}
            autoFocus={autoFocus && key === focused?.key}
            checked={isOn}
            onChange={() => onChoose(key)}
            className="sr-only"
          />
          {text}
        </label>
      ))}
    </div>
  )
}
