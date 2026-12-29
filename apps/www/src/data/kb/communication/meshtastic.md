---
title: 'Meshtastic: связь без интернета'
seo:
  description: 'Как в Шелково обменяться сообщениями без сотовой связи: сколько стоит плата, где скачать Meshtastic, как настроить канал LongFast и проверить связь с соседом.'
sources:
  - url: https://meshtastic.org/docs/overview/
    description: Как устройства передают сообщения по радио без интернета.
  - url: https://meshtastic.org/docs/hardware/devices/
    description: Совместимые платы и их энергопотребление.
  - url: https://meshtastic.org/docs/hardware/devices/heltec-automation/lora32/
    description: Диапазоны частот и радиомодуль SX1262 у Heltec LoRa 32 V3.
  - url: https://vseracii.ru/catalog/aksessuary_zapchasti_pribory/pribory_i_oborudovanie/meshtastic_noda_lora_heltec_v3
    description: Цена платы Heltec V3 без аккумулятора в магазине «Все Рации» 29 декабря 2026 года.
  - url: https://meshtastic.org/docs/software/
    description: Где разработчики публикуют приложения для Android и iPhone.
  - url: https://itunes.apple.com/lookup?id=1586432531&country=ru
    description: 29 декабря 2026 года в российском каталоге Apple не было приложения Meshtastic с этим идентификатором.
  - url: https://meshtastic.org/docs/getting-started/
    description: Антенна, кабель для передачи данных и установка прошивки.
  - url: https://meshtastic.org/docs/getting-started/initial-config/
    description: Выбор региона и настроек радио.
  - url: https://meshtastic.org/docs/software/android/user/connections/
    description: Подключение ноды по Bluetooth на Android.
  - url: https://meshtastic.org/docs/software/apple/user/getting-started/
    description: Подключение ноды и выбор основного канала на iPhone.
  - url: https://meshtastic.org/docs/configuration/radio/bluetooth/
    description: Режимы PIN и отключение Bluetooth при включённом Wi-Fi на ESP32.
  - url: https://meshtastic.org/docs/configuration/radio/security/
    description: Устаревший канал удалённого управления.
  - url: https://adm.digital.gov.ru/app/uploads/files/protokol-21-60-internet-isp021221.pdf#page=9
    description: Пункт 21 решения ГКРЧ № 21-60-04 от 29 ноября 2021 года, страницы 9–10. Условия для 25 и 100 мВт в полосе 868,7–869,2 МГц.
  - url: https://www.itu.int/dms_pub/itu-r/opb/rep/R-REP-SM.2153-8-2021-PDF-E.pdf#page=131
    description: Разница 2,15 дБ между изотропной и эффективной излучаемой мощностью для расчёта с антенной 3 dBi.
  - url: https://www.consultant.ru/document/cons_doc_LAW_398978/3e09e553c06dd5eadecd88d9aab4ffc307d1384e/
    description: Условия освобождения оконечных устройств от регистрации по пункту 23.
  - url: https://meshtastic.org/docs/overview/mesh-algo/
    description: Проверка занятости канала перед передачей и подтверждение группового сообщения.
  - url: https://github.com/meshtastic/firmware/blob/v2.7.26.54e0d8d/src/mesh/RadioInterface.cpp#L100-L106
    description: Разработчики объясняют значение 100% в профиле RU прослушиванием эфира.
  - url: https://github.com/meshtastic/firmware/blob/v2.7.26.54e0d8d/src/mesh/RadioLibInterface.cpp#L392-L400
    description: Прошивка откладывает отправку, если канал занят.
  - url: https://github.com/meshtastic/firmware/blob/v2.7.26.54e0d8d/src/mesh/SX126xInterface.cpp#L344-L359
    description: Как радиомодуль SX1262 обнаруживает передачу LoRa.
  - url: https://github.com/meshtastic/firmware/blob/v2.8.4.518d1da/src/mesh/RadioInterface.cpp#L184-L190
    description: Профиль RU и пояснение разработчиков в версии 2.8.4.
  - url: https://github.com/meshtastic/firmware/blob/v2.8.4.518d1da/src/mesh/RadioLibInterface.cpp#L698-L718
    description: Проверка канала перед отправкой в версии 2.8.4.
  - url: https://github.com/meshtastic/firmware/blob/v2.8.4.518d1da/src/mesh/SX126xInterface.cpp#L657-L719
    description: Как радиомодуль SX1262 проверяет канал в версии 2.8.4.
  - url: https://github.com/meshtastic/firmware/blob/v2.8.4.518d1da/src/mesh/RadioInterface.cpp#L1525-L1536
    description: При нулевом значении TX power прошивка выбирает максимум для региона.
  - url: https://meshtastic.org/docs/configuration/radio/lora/
    description: Профиль RU, мощность, частотный слот и настройки MQTT.
  - url: https://meshtastic.org/docs/configuration/radio/device/
    description: Роли устройств и пересылка чужих сообщений.
  - url: https://meshtastic.org/docs/configuration/radio/channels/
    description: Основной канал и отключение передачи координат по каждому каналу.
  - url: https://github.com/meshtastic/Meshtastic-Android/blob/0b8cf5cb48f4b183a61fda45213e6d68f5ae57ed/core/ui/src/org/meshtastic/core/ui/component/PositionPrecisionPreference.kt#L44-L100
    description: Как на Android отключить отправку координат в канале.
  - url: https://github.com/meshtastic/Meshtastic-Android/blob/0b8cf5cb48f4b183a61fda45213e6d68f5ae57ed/core/resources/composeResources/values-ru/strings.xml
    description: Русские названия кнопок, настроек и статуса доставки на Android.
  - url: https://github.com/meshtastic/Meshtastic-Android/blob/0b8cf5cb48f4b183a61fda45213e6d68f5ae57ed/core/resources/composeResources/values-ru/schema_strings.xml
    description: Названия параметров радио и публикации на карте в русской версии приложения.
  - url: https://github.com/meshtastic/Meshtastic-Apple/blob/dc063d8491599f5f6b558dae3f7980b3dd521453/Meshtastic/Views/Settings/Channels/ChannelForm.swift#L146-L175
    description: Переключатели для основного и дополнительных каналов на iPhone.
  - url: https://github.com/meshtastic/Meshtastic-Apple/blob/dc063d8491599f5f6b558dae3f7980b3dd521453/Localizable.xcstrings
    description: Русские названия вкладок, настроек и статуса доставки на iPhone.
  - url: https://meshtastic.org/docs/overview/encryption/
    description: Общедоступный ключ канала и возможность подменить имя отправителя.
  - url: https://meshtastic.org/docs/configuration/module/mqtt/
    description: Отдельная настройка отправки координат на карту.
  - url: https://meshtastic.org/docs/software/android/user/messages-and-channels/
    description: Канал LongFast и статус доставки в сеть на Android.
  - url: https://meshtastic.org/docs/software/apple/user/messages/
    description: Статус доставки сообщения в общий канал на iPhone.
  - url: https://map.onemesh.ru/
    description: Публичная карта устройств Meshtastic.
  - url: https://map.onemesh.ru/mqtt.html
    description: Другие устройства могут передавать координаты на карту.
---

Через Meshtastic можно обмениваться с соседями короткими сообщениями без интернета и сотовой связи. **Каждому понадобятся телефон и радиоустройство (нода).** Заранее настройте их и проверьте связь между домами.

В Шелково это пока эксперимент. Участники сами покупают и настраивают оборудование. **До покупки** напишите [координатору в Telegram](https://t.me/silentroach). Укажите свою часть посёлка и спросите, какую плату выбрать и с кем поблизости можно проверить связь.

Гарантии, что сообщение дойдёт, нет. Через Meshtastic нельзя позвонить, отправить SMS или зайти в Telegram. Для вызова экстренных служб на эту сеть не рассчитывайте.

[TOC]

## Что понадобится

1. **Приложение Meshtastic.** Сначала установите его на телефон. Для Android скачайте приложение из [Google Play](https://play.google.com/store/apps/details?id=com.geeksville.mesh) или [со страницы разработчиков на GitHub](https://github.com/meshtastic/Meshtastic-Android/releases). Для iPhone проверьте [App Store](https://msh.to/ios). На 29 декабря 2026 года в российском каталоге приложения не было.
2. **Плата на 868 МГц.** В декабре 2026 года в магазине «Все Рации» [Heltec LoRa 32 V3](https://vseracii.ru/catalog/aksessuary_zapchasti_pribory/pribory_i_oborudovanie/meshtastic_noda_lora_heltec_v3) стоила **2 150 ₽ без аккумулятора** (4 300 ₽ за две платы). Проверьте диапазон перед заказом: у V3 есть версии для других частот.
3. **Антенна на 868 МГц** с усилением до 3 dBi по паспорту и питание от USB или аккумулятора. Уточните, что входит в комплект. На случай отключения света запас питания понадобится и для телефона, и для ноды.

Из [других совместимых плат](https://meshtastic.org/docs/hardware/devices/) для дома с Wi-Fi подойдёт LILYGO T3-S3. Для работы от аккумулятора экономичнее Heltec T114 или комплект RAK19007 с RAK4631.

## Как работает сеть

Вы набираете сообщение на телефоне. По Bluetooth оно попадает на вашу ноду. Та передаёт его по радио (LoRa) соседу напрямую или через другие ноды. SIM-карта для этого не нужна. Если промежуточная нода выключится, связь по этому пути пропадёт.

На дальность влияют рельеф, антенна и высота установки. Узнать, слышат ли друг друга ваши устройства, можно только на месте.

## Как подключить телефон

1. **Подключите антенну до включения платы**, иначе можно повредить передатчик.
2. Если на плате ещё нет Meshtastic, [установите официальную прошивку для своей модели](https://meshtastic.org/docs/getting-started/#flash-firmware). Для этого нужен USB-кабель с передачей данных.
3. Включите ноду и Bluetooth на телефоне. На [Android](https://meshtastic.org/docs/software/android/user/connections/) откройте «Подключить» → «Сканировать Bluetooth-устройства». На [iPhone](https://meshtastic.org/docs/software/apple/user/getting-started/) откройте «Подключение». Выберите свою ноду из списка.
4. Если телефон запросит PIN, введите случайный код с экрана ноды (`RANDOM_PIN`) или заданный заранее код (`FIXED_PIN`). Стандартный `123456` после подключения замените своим шестизначным кодом.

Если телефон не видит Heltec V3, проверьте, выключен ли Wi-Fi **на самой ноде**. На платах с ESP32 он отключает Bluetooth.

## Радио и публичный канал

На Android откройте «Настройки» → `LoRa`, на iPhone «Настройки» → «Настройка радио» → `LoRa`. На обеих нодах задайте:

- регион (`Region`): Россия (`RU`);
- мощность передатчика (`TX power`): **`10 dBm`**. При `0` прошивка [выберет максимум для региона](#закон-и-радиоэфир);
- профиль модема («Шаблоны» на Android): `LONG_FAST`;
- частотный слот (`Frequency slot`): `0` (автоматически);
- лимит пересылок (`Hop limit`): `3`.

Сохраняйте изменения перед переходом в другой раздел. На Android в разделе `LoRa` нажмите «Отправить».

В разделе `Device` выберите роль `CLIENT` и режим пересылки `Rebroadcast mode` → `ALL`. Так нода сможет передавать сообщения соседей дальше. Чтобы отключить пересылку, выберите роль `CLIENT_MUTE`.

В разделе `Channels` откройте основной канал (`PRIMARY`). Для проверки используйте стандартный `LongFast` с ключом `PSK` → `AQ==`. Выключите `Uplink` и `Downlink`.

## Как отключить передачу координат

Проверьте **каждый канал** в разделе `Channels`:

- **Android.** Выключите «Местоположение включено». Нажмите «Сохранить», затем **«Отправить» в списке каналов**. До этого изменения остаются на телефоне.
- **iPhone.** В основном канале выключите «Позиции включены», в дополнительных каналах выключите «Разрешить запрос позиции». Сохраните изменения.

В разделе `MQTT` выключите «Публикация на карте» на Android или «Отправка данных на карту» на iPhone (`Map reporting`). Для первой проверки связи выключите и сам модуль `MQTT`, который связывает ноду с интернетом.

## Безопасность

**Канал `LongFast` публичный.** Его ключ известен всем, а имя отправителя можно подделать. Не пишите в канал личные данные, пароли и точные координаты дома.

Используйте актуальную официальную прошивку. Не включайте устаревший канал управления `Legacy Admin channel`. Сеть в Шелково предназначена для переписки и бытовых датчиков. Не подключайте к ней транспорт, исполнительные устройства и системы дистанционного управления.

## Как проверить связь с соседом

1. Договоритесь о времени проверки. Пусть каждый поставит ноду там, где собирается ей пользоваться.
2. Убедитесь, что оба телефона подключены к своим нодам по Bluetooth. Отключите на телефонах Wi-Fi и мобильный интернет, оставьте Bluetooth включённым.
3. Откройте «Сообщения», выберите `LongFast`, напишите «Проверка связи. Как слышно?» и нажмите кнопку отправки. Попросите соседа ответить в том же канале.

«Отправлено в сеть» на Android и «Доставлено в сеть» на iPhone (`Delivered to mesh`) означают, что сообщение приняла хотя бы одна другая нода. Это могла быть нода другого жителя. **Дождитесь ответа соседа**, чтобы проверить связь в обе стороны.

Если ответа нет, сравните на обеих нодах регион, профиль модема, частотный слот, название и ключ канала. Повторите проверку поближе друг к другу.

## Закон и радиоэфир

При мощности передатчика `10 dBm` и усилении антенны 3 dBi расчётная эффективная излучаемая мощность составляет **около 12 мВт** без учёта потерь в кабеле. Если оставить `TX power` на нуле, [прошивка выберет](https://github.com/meshtastic/firmware/blob/v2.8.4.518d1da/src/mesh/RadioInterface.cpp#L1525-L1536) для [региона `RU`](https://meshtastic.org/docs/configuration/radio/lora/#region) `20 dBm`. С той же антенной получится уже около 122 мВт.

В полосе **868,7–869,2 МГц** от регистрации освобождены неспециализированные оконечные устройства с максимальной эффективной излучаемой мощностью до **25 мВт** ([пункт 23 перечня исключений из постановления Правительства РФ № 1800](https://www.consultant.ru/document/cons_doc_LAW_398978/3e09e553c06dd5eadecd88d9aab4ffc307d1384e/)).

В [пункте 21 решения ГКРЧ](https://adm.digital.gov.ru/app/uploads/files/protokol-21-60-internet-isp021221.pdf#page=9) для 25 мВт ограничение по времени передачи не указано. Для **100 мВт** есть условие: передавать не более 10% времени или слушать эфир перед передачей (`LBT`).

На Heltec V3 с Meshtastic 2.7.26 и 2.8.4 нода сама слушает эфир перед отправкой. Если обнаружит другую передачу LoRa, то подождёт. [Этим разработчики объясняют](https://github.com/meshtastic/firmware/blob/v2.8.4.518d1da/src/mesh/RadioInterface.cpp#L184-L190) значение `Duty Cycle` 100% в профиле `RU`. Отдельно включать проверку не нужно.

## Карта ONEmesh

На [карте ONEmesh](https://map.onemesh.ru/) можно посмотреть, какие ноды поблизости передают свои координаты. Для переписки с соседями публиковать свою точку не нужно. Если хотите показать её другим, [настройте отправку координат на карту](/kb/communication/meshtastic/onemesh/).
