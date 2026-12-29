'use client'
import { Dialog } from 'react-aria-components/Dialog'
import { Modal, ModalOverlay } from 'react-aria-components/Modal'
import { Button } from '@/ui/button'
import { useMe } from '../app'
import { keyName } from './keys'
import s from './help.module.css'

/** The keys that work everywhere. Nobody has to learn them: everything can be done with the pointer too. */
export function Keys({ onClose }: { onClose(): void }) {
  const cleaner = useMe().role === 'cleaner'
  const keys: [string, string][] = [
    ['/', 'Find a guest, or say what you need'],
    [keyName('Enter'), 'Do the next step, the dark button'],
    ['Escape', 'One step back'],
    [keyName('Z'), 'Undo your last change'],
    [keyName('Shift+Z'), 'Do it again'],
    ...(cleaner ? [] : ([['N', 'New booking'], ['A', 'Talk with Guest AI']] as [string, string][])),
    ['T', cleaner ? 'Your list' : 'Today'],
    [cleaner ? '1 to 2' : '1 to 9', 'The pages, in their order'],
    ['?', 'This list'],
  ]
  return (
    <ModalOverlay className={s.behind!} isOpen isDismissable onOpenChange={open => !open && onClose()}>
      <Modal className={s.card!}>
        <Dialog aria-labelledby="keys-title" className={s.inner!}>
          <h2 id="keys-title" className="name">
            Keys
          </h2>
          <dl className={s.list}>
            {keys.map(([key, does]) => (
              <div key={key}>
                <dt className="strong">{key}</dt>
                <dd>{does}</dd>
              </div>
            ))}
          </dl>
          <Button onClick={onClose} autoFocus>
            Close
          </Button>
        </Dialog>
      </Modal>
    </ModalOverlay>
  )
}
