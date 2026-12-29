// The one list of things that can be done to a hotel.
import type { z } from 'zod'
import { guestJobs } from './guests'
import { bringJobs } from './bring'
import { forgetJobs } from './forget'
import { billJobs } from './bill'
import { costJobs } from './costs'
import { roomJobs } from './rooms'
import { talkJobs } from './talk'
import { priceJobs } from './prices'
import { connect, hotelJobs } from './hotel'
import type { Job } from './kit'

export const JOBS = { ...guestJobs, ...forgetJobs, ...billJobs, ...costJobs, ...roomJobs, ...talkJobs, ...priceJobs, ...hotelJobs, ...bringJobs }
export type JobName = keyof typeof JOBS
export type ArgsOf<N extends JobName> = z.input<(typeof JOBS)[N]['args']>
/** A job with its details filled in. */
export type Step<N extends JobName = JobName> = { [K in N]: { job: K; args: ArgsOf<K> } }[N]
export const step = <N extends JobName>(job: N, args: ArgsOf<N>) => ({ job, args }) as Step
export const jobOf = (name: string): Job | undefined => (Object.hasOwn(JOBS, name) ? (JOBS[name as JobName] as unknown as Job) : undefined)
connect(jobOf)
export type { Group, Job } from './kit'
