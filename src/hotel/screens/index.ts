'use client'
// Every page of the hotel. They come with the first load, so that no press ever waits for one.
import type { ComponentType } from 'react'
import type { Screen } from '@/ai/types'
import { Bookings } from './bookings/bookings'
import { Calendar } from './calendar/calendar'
import { Chat } from './chat/chat'
import { Housekeeping } from './housekeeping/housekeeping'
import { Messages } from './messages/messages'
import { Payments } from './payments/payments'
import { Prices } from './prices/prices'
import { Record as AiRecord } from './record/record'
import { Reports } from './reports/reports'
import { Rooms } from './rooms/rooms'
import { Settings } from './settings/settings'
import { Today } from './today/today'

export const SCREEN: Record<Screen, ComponentType> = {
  today: Today, calendar: Calendar, rooms: Rooms, bookings: Bookings, housekeeping: Housekeeping, messages: Messages, prices: Prices, payments: Payments, reports: Reports, record: AiRecord, settings: Settings, chat: Chat,
}
