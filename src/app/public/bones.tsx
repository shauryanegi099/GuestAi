// The outlines of the pages before the hotel. Their building is a picture that the browser has already, so only the words are missing.
import { cx } from '@/ui/cx'
import { Bone, Bones } from '@/ui/bones'
import { Mark } from '@/ui/icon'
import door from './entry.module.css'
import s from './bones.module.css'

const Picture = ({ name }: { name: 'door' | 'first' }) => (
  <picture className={s.picture}>
    <source media="(max-width: 999px), (max-height: 619px)" srcSet={`/public/${name}-tall.webp`} />
    <img src={`/public/${name}-wide.webp`} alt="" />
  </picture>
)
const Head = () => (
  <div className={door.head}>
    <span className={door.brand}>
      <Mark />
      Guest AI
    </span>
  </div>
)

/** Signing in, setting up, an invitation: the building, and in its light the fields. */
export const DoorBones = () => (
  <Bones className={door.page}>
    <Head />
    <div className={door.stage}>
      <Picture name="door" />
    </div>
    <div className={cx(door.words, s.light)}>
      <div className={cx(door.column, s.fields)}>
        <Bone w="min(260px, 70%)" h={44} round={12} />
        {[0, 1].map(i => (
          <span key={i}>
            <Bone w={92} />
            <Bone w="100%" h={44} round={12} />
          </span>
        ))}
        <Bone w={118} h={44} round={22} />
      </div>
    </div>
  </Bones>
)

/** The first page: the building, and below it the headline. */
export const FrontBones = () => (
  <Bones className={door.page}>
    <Head />
    <div className={s.front}>
      <Picture name="first" />
    </div>
    <div className={cx(s.light, s.first)}>
      <Bone w="min(560px, 80vw)" h={52} round={14} />
      <Bone w="min(420px, 60vw)" h={52} round={14} />
      <Bone w="min(480px, 72vw)" />
      <span>
        <Bone w={178} h={44} round={22} />
        <Bone w={158} h={44} round={22} />
      </span>
    </div>
  </Bones>
)
