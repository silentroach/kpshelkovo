---
title: Как добавить ноду на карту ONEmesh
seo:
  description: 'Настройки MQTT для Шелково, точность координат и срок хранения истории на ONEmesh. Как показать ноду на карте и отключить отправку координат.'
sources:
  - url: https://map.onemesh.ru/
    description: Публичная карта нод Meshtastic.
  - url: https://map.onemesh.ru/mqtt.html
    description: Настройки сервера ONEmesh, срок появления точки, хранение и удаление истории.
  - url: https://map.onemesh.ru/city-topics.html
    description: Код SKH для Ступино и Каширы.
  - url: https://meshtastic.org/docs/configuration/module/mqtt/
    description: Содержание отчёта, согласие на отправку, точность и минимальный интервал.
  - url: https://github.com/meshtastic/firmware/blob/v2.8.4.518d1da/src/mqtt/MQTT.cpp#L350-L352
    description: Нода может подключиться к серверу для отчётов даже при выключенной пересылке сообщений каналов.
  - url: https://github.com/meshtastic/Meshtastic-Android/blob/0b8cf5cb48f4b183a61fda45213e6d68f5ae57ed/core/resources/composeResources/values-ru/schema_strings.xml
    description: Названия параметров MQTT в русской версии приложения.
  - url: https://github.com/meshtastic/Meshtastic-Android/blob/0b8cf5cb48f4b183a61fda45213e6d68f5ae57ed/feature/settings/src/org/meshtastic/feature/settings/radio/component/MQTTConfigItemList.kt#L268-L275
    description: На Android переключатель JSON доступен только для части прошивок.
  - url: https://github.com/meshtastic/Meshtastic-Apple/blob/dc063d8491599f5f6b558dae3f7980b3dd521453/Meshtastic/Views/Settings/Config/Forms/MQTTConfig.swift#L87-L127
    description: Настройки сервера и отчётов на iPhone, отсутствие переключателя JSON.
  - url: https://github.com/meshtastic/Meshtastic-Apple/blob/dc063d8491599f5f6b558dae3f7980b3dd521453/Localizable.xcstrings#L318915-L318994
    description: Русское название переключателя отправки данных на карту на iPhone.
  - url: https://meshtastic.org/docs/configuration/radio/channels/
    description: Передача координат и сообщений в каждом канале.
  - url: /kb/communication/meshtastic/
    description: Как отключить передачу координат по радио на Android и iPhone.
  - url: https://meshtastic.org/docs/software/android/user/messages-and-channels/
    description: Сохранение настроек канала на ноде.
  - url: https://meshtastic.org/docs/configuration/radio/lora/
    description: Как действуют настройки OK to MQTT и Ignore MQTT.
  - url: https://meshtastic.org/docs/configuration/radio/position/
    description: Фиксированные координаты стационарной ноды.
  - url: https://github.com/meshtastic/Meshtastic-Apple/blob/dc063d8491599f5f6b558dae3f7980b3dd521453/Meshtastic/Views/Settings/Config/Forms/PositionConfig.swift#L132-L175
    description: При включении фиксированной позиции iPhone передаёт ноде текущие координаты телефона.
  - url: https://meshtastic.org/docs/configuration/radio/bluetooth/
    description: На ESP32 Wi-Fi отключает Bluetooth.
---

На [карте ONEmesh](https://map.onemesh.ru/) соседи смогут увидеть примерное местоположение вашей ноды Meshtastic. Для [переписки по радио](/kb/communication/meshtastic/) карта не нужна. Чтобы отправлять на неё данные, понадобится интернет на ноде или телефоне.

**ONEmesh хранит историю местоположения 30 дней.** При точности 729 м нода округляет только широту и долготу. В отчёте остаются высота, постоянный идентификатор и имя ноды, модель, версия прошивки, роль, настройки радио, название основного канала и число устройств, которые нода недавно слышала.

## Как отправлять на карту только данные о ноде

Сохраняйте изменения перед переходом в другой раздел.

1. Откройте `Channels`. В каждом канале выключите `Uplink` и `Downlink`, чтобы нода не пересылала переписку между радио и интернетом. [Отключите передачу координат по радио](/kb/communication/meshtastic/#как-отключить-передачу-координат). На Android нажмите «Сохранить», затем «Отправить» в списке каналов.
2. В разделе `LoRa` выключите `OK to MQTT`. Так вы просите другие ноды не пересылать ваши сообщения из `LongFast` в интернет. Они могут проигнорировать просьбу. Включите `Ignore MQTT`, чтобы ваша нода отбрасывала радиосообщения, которые уже прошли через интернет.
3. Для стационарной ноды откройте `Position` и выберите `GPS mode` → `DISABLED`. На Android включите «Фиксированная позиция» и задайте координаты вручную или с телефона. На iPhone разрешите приложению доступ к геолокации, подойдите к месту установки и включите «Фиксированная позиция». Подтвердите отправку текущих координат телефона на ноду.

## Настройки MQTT для Шелково

В разделе `MQTT` включите `MQTT enabled`. Для передачи через телефон по Bluetooth включите `Client proxy`. Если нода сама выходит в интернет по Wi-Fi, выключите `Client proxy`. На платах с ESP32 при включённом Wi-Fi Bluetooth не работает.

- `Server address`: `mqtt.onemesh.ru`.
- `Username`: `onemesh`, `Password`: `onecat`. Это [общие данные для подключения к ONEmesh](https://map.onemesh.ru/mqtt.html).
- `Root topic`: `msh/RU/SKH`. Код `SKH` объединяет [Ступино и Каширу](https://map.onemesh.ru/city-topics.html).
- `TLS` и `Encryption`: включите. Если есть переключатель `JSON output`, выключите его.
- `Map reporting`: включите «Публикация на карте» на Android или «Отправка данных на карту» на iPhone. Подтвердите согласие на отправку координат.
- `Map report position precision`: `729 м`. Интервал отчёта: `3600` секунд (не чаще раза в час).

Сохраните настройки. `TLS` защищает соединение с сервером. Сам [отчёт для карты](https://meshtastic.org/docs/configuration/module/mqtt/#map-reporting-enabled) остаётся незашифрованным даже при включённом `Encryption`. Если соединение по `TLS` не работает, отключите отправку отчётов до устранения проблемы.

## Как проверить и отключить публикацию

Точка может появиться [на карте](https://map.onemesh.ru/) через несколько часов. Если её нет, проверьте подключение к интернету, координаты ноды и согласие на отправку отчётов.

Чтобы прекратить отправку, выключите `Map reporting`. Проверьте, что ни в одном канале нода не передаёт координаты по радио: иначе другие ноды могут передать их на карту. Чтобы удалить точку или очистить историю, напишите в одну из [групп ONEmesh](https://map.onemesh.ru/mqtt.html).
