## MODIFIED Requirements

### Requirement: Метаданные карточки доступны во frontmatter

`/map/[slug]/index.md` SHALL начинаться с YAML frontmatter: `title`, lifecycle `status` (`existing`, `planned`, `underConstruction`), `map.coordinates` с числовыми `lat` и `lng` по `public-coordinate-precision`. Код `category` и адрес `address` SHALL передаваться при наличии. `status` SHALL NOT означать текущую открытость. Расписание SHALL следовать `place-opening-hours`. Внутренние редакционные и технические поля и неизвестные необязательные сведения SHALL NOT публиковаться автоматически.

#### Scenario: Карточка с адресом

- **WHEN** потребитель читает Markdown-карточку места с адресом и категорией
- **THEN** frontmatter содержит название, код категории, lifecycle-статус, адрес и числовые координаты места с установленной публичной точностью
- **AND** для извлечения этих сведений не требуется разбирать русские подписи в body

#### Scenario: Необязательные сведения отсутствуют

- **WHEN** у места нет категории, адреса, связанного контакта, расписания и редакционного закрытия
- **THEN** frontmatter не содержит ключей `category`, `address`, `contact_url`, `opening_hours` и `availability`
- **AND** отсутствующие сведения не заменяются пустыми полями, `null` или строкой `undefined`
- **AND** название, lifecycle-статус, координаты и обязательные ссылки остаются доступны
