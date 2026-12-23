# Что агент получает из llms.txt

[Задача #1522](https://github.com/silentroach/kpshelkovo/issues/1522) · Локальная сборка `7aa4e536`, 23 декабря 2026 года

**Для поиска ссылок хватает текущего путеводителя.** Парсер [Answer.AI llms-txt 0.0.8](https://pypi.org/project/llms-txt/0.0.8/) извлёк 21 ссылку из 21. Названия, адреса, порядок и все 20 описаний сохранились. У ссылки на схему мероприятий описания нет. Два абзаца после списка в разделе «Мероприятия по датам» пропали из результата разбора.

[Генератор путеводителя](/apps/www/src/lib/llms.ts) выводит оба абзаца в Markdown. Клиент, который читает только результат разбора, пропустит, например, что `through` включает последний день события и что прошедшая дата не подтверждает проведение. [Инструкция по разделам](/apps/www/public/.well-known/agent-skills/site-sections/SKILL.md) отдельно поясняет границы каталога и выбор `icsUrl`, но этих двух уточнений в ней нет.

Причина в [правилах парсера](https://github.com/AnswerDotAI/llms-txt/blob/0.0.8/llms_txt/miniparse.py#L18-L30): после H2 он собирает ссылки из строк списка и читает описание до конца строки. Когда оба абзаца перенесли в строку ссылки на JSON в памяти, парсер сохранил оба. Для будущей правки стоит распределить короткие пояснения по соответствующим ссылкам. Проверка охватывает один парсер; поведение конкретного агента по ней предсказать нельзя.

Дополнительных сценариев для ARD и WebMCP в задаче нет. Сохраняем [решение по llms-full.txt](/docs/decisions/036-llms-v2-guides.md): для массовой обработки уже есть полные наборы данных.

## Как повторить

Из корня проекта выполните `pnpm --dir apps/www build`. В отдельном окружении Python с `llms-txt==0.0.8` запустите:

```python
from pathlib import Path
from llms_txt.miniparse import parse_llms_txt

text = Path('apps/www/dist/site/llms.txt').read_text()
data = parse_llms_txt(text)
for name, items in data['sections'].items():
    print(name, len(items))
links = [x for group in data['sections'].values() for x in group]
assert [f"- [{x['title']}]({x['url']})" + (': '+x['desc'] if x['desc'] else '') for x in links] == [
    line for line in text.splitlines() if line.startswith('- ')
]
paragraphs = [p for p in text.split('\n\n') if p.startswith(('Markdown дня', 'Каталог содержит'))]
print([p in str(data) for p in paragraphs])
line = next(s for s in text.splitlines() if s.startswith('- [Все опубликованные мероприятия'))
trial = text.replace('\n\n' + '\n\n'.join(paragraphs), '').replace(line, line + ' ' + ' '.join(paragraphs))
desc = parse_llms_txt(trial)['sections']['Мероприятия по датам'][1]['desc']
print([p in desc for p in paragraphs])
```

В трёх разделах получилось 15, 3 и 3 ссылки. Для исходного файла результат `[False, False]`, для копии `[True, True]`.

## ARD и WebMCP в [Lighthouse Agentic Browsing 13.8.0](https://github.com/GoogleChrome/lighthouse/blob/v13.8.0/core/config/default-config.js)

**[Agentic Resource Discovery (ARD)](https://agenticresourcediscovery.org/spec/)** позволяет агентам и реестрам найти описания API, инструкций (skills) и инструментов издателя в одном манифесте.
[Lighthouse ищет манифест](https://github.com/GoogleChrome/lighthouse/blob/v13.8.0/core/gather/gatherers/agentic/ard.js) в том числе по `rel="ard"` и `/.well-known/ard.json`. Если сайт его не объявил и проверка вернула 404, [аудит схемы](https://github.com/GoogleChrome/lighthouse/blob/v13.8.0/core/audits/agentic/ard-schema.js) неприменим.

На сайте [каталог API и индекс skills](/apps/www/src/lib/root-public-surface.ts) уже опубликованы отдельно. `/.well-known/api-catalog` перечисляет ленты и их контракты, а [инструкция по разделам](/apps/www/public/.well-known/agent-skills/site-sections/SKILL.md) помогает выбрать источник. Рассмотреть ARD стоит, если конкретный клиент ищет ресурсы через этот протокол и пропускает наши ленты или инструкции.

**[WebMCP](https://developer.chrome.com/docs/ai/webmcp)** позволяет агенту вызвать действие на открытой странице через размеченную форму или инструмент, зарегистрированный в JavaScript.
Lighthouse показывает [список инструментов](https://github.com/GoogleChrome/lighthouse/blob/v13.8.0/core/audits/webmcp-registered-tools.js), отмечает [формы без разметки](https://github.com/GoogleChrome/lighthouse/blob/v13.8.0/core/audits/webmcp-form-coverage.js) и [проверяет схемы](https://github.com/GoogleChrome/lighthouse/blob/v13.8.0/core/audits/webmcp-schema-validity.js). Без инструментов и ошибок регистрации проверка схем неприменима.

Если агент в поддерживаемом браузере регулярно не справляется с поисковой формой, стоит испытать WebMCP для передачи запроса [поиску Pagefind](/apps/www/src/lib/search/client.ts). На одинаковых запросах можно сравнить, как часто агент находит нужную страницу через форму и через инструмент.
