// A whole page of the hotel that is still coming. Everything stands where it will stand, so that nothing moves when it is there.
import type { CSSProperties } from 'react'
import type { Screen } from '@/ai/types'
import { Bone, Bones, Lines, Rooms } from '@/ui/bones'
import { cx } from '@/ui/cx'
import s from './bones.module.css'

const PAGES = [42, 64, 48, 74, 104, 82, 52]
/** Who stays from which night on, and how long, in the rows of a calendar. Only a shape. */
const STAYS = ['1.5-3 5.5-4', '1.5-3 4.5-3 8.5-3', '0-1.5 6.5-2 9.5-4', '0-5.5 9.5-2', '0-2.5 4.5-3 10.5-3', '5.5-3 10.5-2', '0-5.5 5.5-3', '1.5-2 5.5-2 7.5-2', '2.5-3 6.5-2', '0-3.5 5.5-3 9.5-4', '3.5-4 8.5-2', '0-2.5 6.5-5'].map(row => row.split(' ').map(stay => stay.split('-')))
const between = ([from, long]: string[]) => ({ '--from': from, '--long': long }) as CSSProperties

/** words: a sentence in the place of the headline, if there is something to say. */
export function HotelBones({ page = 'today', words }: { page?: Screen; words?: string }) {
  const kind = page === 'today' ? 'board' : page === 'rooms' ? 'hotel' : page === 'calendar' || page === 'prices' ? 'sheet' : 'list'
  const outline = (
    <Bones className={s.page} data-bones={kind}>
      <div className={s.head}>
        <Bone w={132} h={15} />
        <div className={s.pages}>
          {PAGES.map(w => (
            <Bone key={w} w={w} />
          ))}
        </div>
        <Bone w={72} className={s.find} />
        <Bone w={110} className={s.new} />
      </div>
      {kind === 'board' ? (
        <div className={s.board}>
          {words ? <span className={s.says}>{words}</span> : <Bone w={176} h={28} round={8} className={s.says} />}
          <div className={s.side}>
            <div />
            <div />
          </div>
          <div className={s.sheets}>
            <div>
              <div className={s.tiles}>
                {Array.from({ length: 7 }, (_, i) => (
                  <Bone key={i} w="auto" h={74} round={8} />
                ))}
              </div>
              <Lines many={4} high={70} />
            </div>
            <div />
          </div>
        </div>
      ) : kind === 'hotel' ? (
        <div className={s.hotel}>
          <Rooms className={s.house} />
          <div className={s.lead}>
            {words ? (
              <span className={cx('answer large', s.words)}>{words}</span>
            ) : (
              <>
                <Bone w="min(380px, 78vw)" h={54} round={14} />
                <Bone w="min(260px, 56vw)" h={54} round={14} />
              </>
            )}
            <Bone w={196} className={s.when} />
            <div className={s.counts}>
              {[62, 70, 88, 48].map(w => (
                <Bone key={w} w={w + 20} h={14} />
              ))}
            </div>
          </div>
          <div className={s.lit}>
            <Bone w="min(300px, 70%)" h={24} round={8} />
            <Bone w="min(440px, 92%)" />
          </div>
          <Lines many={5} className={s.lines} />
        </div>
      ) : (
        <div className={cx(s.work, page === 'calendar' && s.slim, page === 'chat' && s.chat)}>
          <div className={s.top}>
            {words ? <span className={cx('answer', s.title)}>{words}</span> : <Bone w="min(420px, 74vw)" h={42} round={12} />}
            <div className={s.controls}>
              {[32, 72, 32, 100, 130].map((w, i) => (
                <Bone key={i} w={w} h={32} round={16} />
              ))}
            </div>
          </div>
          {kind === 'sheet' ? (
            <div className={s.sheet}>
              <div className={s.days}>
                {Array.from({ length: 14 }, (_, i) => (
                  <span key={i}>
                    <Bone w={26} h={10} />
                    <Bone w={28} h={20} />
                    <Bone w={24} h={9} />
                  </span>
                ))}
              </div>
              {STAYS.map((stays, i) => (
                <div key={i} className={s.room}>
                  <Bone w={40} />
                  {stays.map((stay, n) => (
                    <span key={n} className={s.at} style={between(stay)}>
                      <Bone w="auto" h={31} round={5} />
                    </span>
                  ))}
                </div>
              ))}
            </div>
          ) : (
            <Lines many={12} className={s.lines} />
          )}
        </div>
      )}
      <div className={s.box} />
    </Bones>
  )
  if (!words) return outline
  return (
    <>
      {outline}
      <h1 role="status" className="sr">
        {words}
      </h1>
    </>
  )
}
