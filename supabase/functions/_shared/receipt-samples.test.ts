// Real receipts from the owner (Optima24, Simbank app, O!Деньги, Simba PDF),
// typed out the way OCR returns them: row by row, or labels and values apart.
import { describe, expect, it } from "vitest";
import { parseAmounts } from "./receipt-amounts";

const optima = `Optima24
Откуда
•••• 3605
Дата и время
03 окт. 2026, 12:44
Операция
Перевод по QR от Данил Т., получатель
Чынгыз М.
Реквизиты
Чынгыз М.
Сумма
250,00 KGS
Комиссия
0,00 KGS
Сумма с учетом комиссии
250,00 KGS
Optima Bank
Исполнен`;

const simbankRows = `15:23 M 1 kB/s LTE+ 67 %
Платеж успешно проведен
- 55,00 C
Перевод по QR
Детали транзакции
Дата и время 28.11.2026, 15:22
Номер квитанции P1128092252919
Оплачено со счета 1033220224834703
Получатель ОПЛАТА ПО ЕДИНОМУ QR
(КЭШАУТ) МПЦ
Итого 55,00 C
Поставщик услуги qr.dcb.kg
Реквизит Нуржан Ш.
Получатель Нуржан Ш.
Идентификатор транзакции 01kdq0apz252megsyt5cx6gq
b7
ID ELQR d50d53b2-0f01-470c-8852-
1b05dde3f321
Назначение платежа Оплата услуг. Получатель:
Перевод по QR. 996779050
561/996779050561/
Simbank/55.00 01a22176-
f176-7364-b7e5-
На главную
Сумма 55.00 KGS`;

const simbankColumns = `15:23
67 %
Платеж успешно проведен
- 55,00 €
Перевод по QR
Детали транзакции
Дата и время
Номер квитанции
Оплачено со счета
Получатель
Итого
Поставщик услуги
Реквизит
Получатель
Идентификатор транзакции
ID ELQR
Назначение платежа
28.11.2026, 15:22
P1128092252919
1033220224834703
ОПЛАТА ПО ЕДИНОМУ QR
(КЭШАУТ) МПЦ
55,00 €
qr.dcb.kg
Нуржан Ш.
Нуржан Ш.
01kdq0apz252megsyt5cx6gq
b7
d50d53b2-0f01-470c-8852-
1b05dde3f321
Оплата услуг. Получатель:
Перевод по QR. 996779050
561/996779050561/
Simbank/55.00 01a22176-
f176-7364-b7e5-
На главную`;

const odengi = `О!Деньги
Квитанция №542923476784
28.11.2026 14:55:48
Оплачено
305,00 с
Итоговая сумма
305,00 с
Источник средств
Эл. кошелёк
Назначение платежа
DCB
Нуржан Ш.
ОПЛАЧЕНО
через О!Деньги
ОсОО «Грин Телеком Сервис»
Чек
7ef6b929fa80891b0ae7ddedaff7a058`;

const simbaRows = `260,00 c
Платеж прошел успешно
Simba
Получатель Чынгыз М.
Аккаунт ELQR
Отправитель Нуржан Ш***
Аккаунт *2223 | Simbank
Код авторизации 722723
RRN 030336722723,
aa73ee9b-f1f7-4307-
b76b-971b794cae4a
Сумма 260,00 c
Плата за кредит 0,00 c
Дата 22:53 11.12.2026
Комментарий`;

const simbaColumns = `260,00 c
Платеж прошел успешно
Simba
Получатель
Аккаунт
Отправитель
Аккаунт
Код авторизации
RRN
Чынгыз М.
ELQR
Нуржан Ш***
*2223 | Simbank
722723
030336722723,
aa73ee9b-f1f7-4307-
b76b-971b794cae4a
Сумма
Плата за кредит
260,00 c
0,00 c
Дата
Комментарий
22:53 11.12.2026`;

describe("parseAmounts on the owner's receipts", () => {
  it.each([
    ["Optima24", optima, [250]],
    ["Simbank, rows", simbankRows, [55]],
    ["Simbank, labels and values apart", simbankColumns, [55]],
    ["O!Деньги", odengi, [305]],
    ["Simba PDF, rows", simbaRows, [260]],
    ["Simba PDF, labels and values apart", simbaColumns, [260]],
  ])("%s: only the paid amount", (_name, text, expected) => {
    expect(parseAmounts(text)).toEqual(expected);
  });
});
