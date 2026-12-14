# Публикация dsh-tinyasr

Начиная с 1.12, для архива из связанного с DSH checkout используйте `npm run pack:release`.
Скрипт упаковывает публичный YAML в отдельном временном каталоге. Обычный `npm pack` откажется
собирать архив с локальным YAML; копировать публичный патч поверх рабочего больше не нужно.

Практическое руководство: как вывести плагин из личного workspace в публичный GitHub-репозиторий,
npm-пакет и каталог плагинов DSH (awesome-dsh-plugin → dshmarket). Ничего из описанного здесь
нельзя выполнять вслепую: сначала прочитайте раздел «Перед публикацией», потому что текущий
`cordis.patch.yml` содержит абсолютные пути этой машины и в таком виде публиковать его нельзя.

Короткий английский чек-лист — в конце документа.

## 0. Состояние (обновлено 5 декабря 2026)

| Проверка | Результат |
| --- | --- |
| Репозиторий | **создан**: <https://github.com/DrMaks22/dsh-tinyasr>, ветка `main`, тема `dsh-plugin` |
| Релиз | **v1.3.0** с архивом `dsh-tinyasr.tgz` (стабильное имя для `latest/download`) |
| CI | `test` (зелёный), `publish` (ждёт секрет `NPM_TOKEN`), `pages` (индекс плагина) |
| DSH-индекс | <https://drmaks22.github.io/dsh-tinyasr/index.json> — проверен родным валидатором DSH |
| Каталог | PR <https://github.com/awesome-dsh-plugin/awesome-dsh-plugin/pull/21320> принят, категория `voice` |
| Витрина | <https://github.com/DrMaks22/dsh-plugins> · <https://drmaks22.github.io/dsh-plugins/> |
| npm | опубликован `dsh-tinyasr@1.6.0` (первый релиз проходит через staged publishing и подтверждается 2FA) |
| Версия | `package.json` и верхняя запись `CHANGELOG.md` — `1.3.0`, тег `v1.3.0` |

Разделы 2–5 ниже описывают уже выполненный сценарий: держите их как справку для повторной
публикации (новый релиз, восстановление после сбоя) и для проверки того, что всё сделано верно.

## 1. Перед публикацией: убрать абсолютные пути и локальные данные

### 1.1. Проблема

`cordis.patch.yml` — это конфигурация по умолчанию, которая уедет в npm-пакет и в публичный
репозиторий. Сейчас в нём записаны абсолютные пути этой машины:

```
/Users/<user>/Documents/…/tinyasr/…
```

для `binary`, `serveBinary`, `model`, `vad`, `cacheDir`, `dataDir`, `glossaryPath`. Публиковать
их нельзя: они бесполезны для других пользователей, раскрывают структуру домашнего каталога и
ломают установку.

### 1.2. Что должно быть в опубликованных значениях по умолчанию

Опубликованный патч должен содержать только заглушки и производные пути, а реальные пути
пользователь задаёт у себя. `index.js` требует, чтобы `binary`, `model` и `vad` были абсолютными
путями, поэтому заглушки должны выглядеть как абсолютные:

```yaml
- insert:
    - id: tinyasr-speech-to-text
      name: dsh-tinyasr
      config:
        providerId: tinyasr-local
        binary: /ABSOLUTE/PATH/TO/tinyasr/target/release/tinyasr-cli
        model: /ABSOLUTE/PATH/TO/tinyasr/models/MODEL.tzf.gz
        vad: /ABSOLUTE/PATH/TO/tinyasr/models/silero_vad.onnx.gz
        # serveBinary, cacheDir, dataDir, glossaryPath выводятся из этих путей,
        # поэтому в публичном патче их можно не дублировать.
        autoLanguages: [ru, en]
        strategy: ru-first
        primaryLanguage: ru
        fallbackLanguage: en
        polish: true
        polishProvider: deepseek-account
        polishModel: deepseek-flash
        resident: true
```

`serveBinary` по умолчанию берётся как `dirname(binary)/tinyasr-serve`; `cacheDir` — как
`dirname(model)/cache`; `dataDir` — как `dirname(cacheDir или model)/data`; `glossaryPath` — как
`dataDir/glossary.json`. Это видно в `index.js` (`apply`, строки с `??`).

Проверка перед коммитом:

```sh
grep -n "/Users/" cordis.patch.yml package.json README.md NOTICE.md locale/*.json
# должно быть пусто
```

**Важное ограничение текущего кода.** `index.js` при старте бросает ошибку, если `binary`,
`model` или `vad` не абсолютные. Заглушка `/ABSOLUTE/PATH/TO/…` формально абсолютная, поэтому
Host загрузится, карточка покажет «Нужны файлы», а распознавание будет возвращать ошибку, пока
пользователь не пропишет пути. Это безопасный, но не идеальный первый опыт. Правильное решение —
изменение в `index.js`: не падать при отсутствии путей, а показывать в карточке состояние «не
настроено» и позволять задать пути через настройки (`dataDir/settings.json`). Согласуйте это
изменение до публикации; в README уже описан способ настройки через
`$DSH_HOME/profiles/<profile>/cordis.patch.yml`.

### 1.3. Не публиковать данные пользователя

`data/`, `cache/`, `tinyasr/models/`, `tinyasr/target/`, `events.jsonl`, `corpus/` (там аудио и
расшифровки), `client.log`, `settings.json` — локальные данные. В npm-пакет они не входят
благодаря `files`, но в git они попадут, если не добавить `.gitignore`:

```gitignore
node_modules/
data/
cache/
*.tgz
.DS_Store
```

Перед первым `git add .` проверьте `git status`; каталог `data/corpus` содержит реальные записи
голоса.

## 2. GitHub: публичный репозиторий

Рекомендуемое имя — `dsh-tinyasr` (совпадает с именем npm-пакета). Владелец — личный аккаунт
`DrMaks22` или отдельная организация под плагины (см. раздел 6).

```sh
cd ~/Documents/deepseek-harness/default-workspace/dsh-tinyasr
git init -b main
git add .
git commit -m "dsh-tinyasr 1.3.0: offline tinyasr dictation for DSH"
gh repo create DrMaks22/dsh-tinyasr --public --source=. --remote=origin \
  --description "Offline Russian and English dictation for DeepSeek Harness via tinyasr"
git push -u origin main
gh repo edit --add-topic dsh-plugin,deepseek-harness,speech-to-text,dictation,russian,offline,tinyasr
```

Требования каталога awesome-dsh-plugin к репозиторию (см. `contributing.md`, ссылка в разделе 8):

- в `package.json` объявлен `dsh.bundle` (у нас есть) — одного `dsh.client` недостаточно;
- реальный рабочий код, а не заглушка;
- репозиторий создан **не менее 1 суток** назад на момент PR (проверяется CI);
- добавлен topic `dsh-plugin` (обязателен);
- проект поддерживается.

Что положить в репозиторий:

- `README.md` (готов), `LICENSE` (полный GPL-3.0, готов), `NOTICE.md`, `CHANGELOG.md`;
- `icon.png` 256×256 (готов) — для витрины маркетплейса нужен **растровый** файл, хостимый на
  GitHub; SVG для `icon:` в записи каталога не принимается;
- скриншоты: положите 1–8 файлов, например `docs/assets/screenshot-1.png`, и задекларируйте их в
  `screenshots.json` в корне репозитория (`["docs/assets/screenshot-1.png", …]`) — формат описан
  в `contributing.md`; без файла витрина попробует вытащить картинки из README;
- `.github/workflows/` — опционально, см. раздел 7.

Релизы и теги:

```sh
git tag -a v1.3.0 -m "dsh-tinyasr 1.3.0"
git push origin v1.3.0
gh release create v1.3.0 --title "dsh-tinyasr 1.3.0" --notes-file CHANGELOG.md
```

Для установки без npm (GitHub-only) приложите к релизу tarball `npm pack` и укажите его в записи
каталога полем `tarball:`; имя ассета лучше делать без версии при ссылке на `latest`, либо
пинить тег. У нас публикация в npm предпочтительна: prebuilt-установка не требует разрешения
build-скриптов.

## 3. Как плагин установлен сегодня и почему `private: true` мешает

Сейчас бандл установлен **из локального каталога**: DSH линкует checkout в профиль
(`~/.dsh/profiles/desktop/node_modules/dsh-tinyasr` — симлинк), а в `~/.dsh/profiles/desktop/package.json`
добавлена строка `dsh-tinyasr` в `dsh.profile.bundles`. Это же делает действие
`plugin_manager` `install_bundle` при установке из папки.

`private: true` в `package.json`:

- **разрешает** локальную линковку — поэтому плагин и работает в workspace;
- **запрещает** `npm publish` (npm отвечает `This package has been marked as private`) и не даёт
  установить пакет из registry;
- npm-реестр не индексирует такой пакет, значит маркетплейсу нечего показать.

Для публичного релиза `private` должен отсутствовать или быть `false` — в текущем `package.json`
он удалён. Если хочется подстраховаться от случайной публикации, используйте `npm publish
--dry-run`, 2FA и `prepublishOnly`-проверки, но не `private: true`.

Как установить после публикации:

```sh
dsh plugin --profile <profile> add dsh-tinyasr            # из npm
dsh plugin --profile <profile> add ./dsh-tinyasr         # локальный checkout (linked)
```

В DSH Desktop ставьте через **Plugins → Add plugin** или `plugin_manager` `install_bundle`.
Осторожно: у Desktop профиль называется `desktop`, а `dsh plugin --profile web add …` поставит
пакет в `profiles/web` и в Desktop он не появится (это прямо описано в README dshmarket). Новый
бандл может активироваться через HMR, но замену уже установленного пакета Host подхватывает
только после перезапуска; после установки проверьте карточку и кнопку **Проверить движок**.

## 4. Публикация в npm

### 4.1. Подготовка

```sh
npm login                 # сейчас на машине нет авторизации (npm whoami → ENEEDAUTH)
npm whoami
npm view dsh-tinyasr version   # 404 = имя свободно (проверено 2026-12-05)
```

Включите 2FA в npm (`npm profile enable-2fa auth-and-writes`): npm требует одноразовый код при
публикации, если 2FA включён.

### 4.2. Версия и содержимое пакета

- Версия в `package.json` — `1.3.0`. Согласуйте её с `CHANGELOG.md` (сейчас верхняя запись
  `1.11.0`) и с тегом `v1.3.0`; при расхождении npm и GitHub будут выглядеть как разные релизы.
  Поднять версию из командной строки: `npm version 1.3.0 --no-git-tag-version` (тег ставится
  отдельно, см. раздел 2).
- `files` — белый список того, что реально нужно во время работы: `index.js`, `client.js`, `lib`,
  `cordis.patch.yml`, `locale/*.json`, `icon.svg`, `icon.png`, `README.md`, `NOTICE.md`,
  `CHANGELOG.md`, `LICENSE`. npm всегда добавляет `package.json`, `README` и `LICENSE`.
- В пакет **не должны** попадать бинарники tinyasr, модели, `data/`, `cache/`, тесты и локальные
  настройки. Это и вопрос размера, и вопрос GPL: бинарник и модели tinyasr — GPL-3.0, а плагин их
  не перераспространяет (см. `NOTICE.md`). Если когда-нибудь начнёте распространять их вместе с
  плагином, GPL потребует опубликовать полный соответствующий исходный код tinyasr.
- Убедитесь, что `cordis.patch.yml` содержит заглушки, а не пути этой машины (раздел 1).

Проверка состава пакета:

```sh
npm pack --dry-run
npm pack && tar -tzf dsh-tinyasr-1.3.0.tgz
rm dsh-tinyasr-1.3.0.tgz
```

### 4.3. Публикация

```sh
npm publish --access public
```

`access public` для unscoped-имени не обязателен, но не мешает. Если позже захотите scoped-имя
(`@org/dsh-tinyasr`), без `--access public` npm опубликует его как приватный.

Опционально — provenance (подпись происхождения сборки): `npm publish --provenance --access public`
работает из GitHub Actions при публичном репозитории и разрешении `id-token: write`
(см. раздел 7).

### 4.4. Проверка после публикации

Не доверяйте сообщению `+ dsh-tinyasr@1.3.0`. Для нового имени npm иногда оставляет на несколько
минут `0.0.0-stage` или отдаёт `Not found` на tarball — это описано в `contributing.md`, и ревьюер
каталога будет проверять registry. Проверяйте артефакт:

```sh
npm view dsh-tinyasr dist-tags.latest      # должно быть 1.3.0
npm view dsh-tinyasr dist.tarball           # ссылка должна скачиваться
npm pack dsh-tinyasr@1.3.0 --dry-run
```

И установите в чистый профиль, а не только в рабочий:

```sh
dsh plugin --profile <test-profile> add dsh-tinyasr
```

Для читателей из Китая зеркала (`registry.npmmirror.com`) могут отставать; если `latest` там
указывает на `-stage`, попросите зеркало синхронизироваться
(`curl -X PUT https://registry.npmmirror.com/dsh-tinyasr/sync`) и подождите несколько минут.

### 4.5. Почему `private` должен быть `false`

`private: true` — это не «скрытая публикация», а полный запрет публикации. npm отказывает
`npm publish`, registry не отдаёт пакет, `dsh plugin add dsh-tinyasr` не может его разрешить, а
каталог awesome-dsh-plugin не сможет связать запись с npm-пакетом. Для публичного релиза
`private` просто удаляют (что и сделано).

### 4.6. `engines.dsh` — по желанию

Установленная документация DSH (`$DSH_INSTALL_DIR/docs/user/develop/basic/publish.md`, раздел
«The bundle manifest») рекомендует объявлять поддерживаемые версии Host:

> Declare the DSH releases the bundle supports with an `engines.dsh` SemVer range … without
> `engines.dsh`, they check its `@deepseek-ai/dsh*` peer dependency ranges instead.

Это не жёсткое требование: без `engines.dsh` и без peer-зависимостей на `@deepseek-ai/*` проверка
совместимости просто не выполняется. Плагин проверен на DSH `0.2.2-rc.5`; минимальную
поддерживаемую версию нужно подтвердить на чистой установке. Когда она известна, добавьте:

```json
"engines": { "dsh": ">=0.2.2-0" }
```

Значение выше — пример формы, а не подтверждённый диапазон; не публикуйте его, пока не проверили
на чистом профиле. Если добавите, тот же диапазон продублируйте в записи каталога (поле
`versions[].engines.dsh` в индексе).

## 5. Маркетплейс DSH: awesome-dsh-plugin → dshmarket

### 5.1. Куда идти

dshmarket — это приложение маркета, а **не** каталог. В README dshmarket в разделе
«Submit your plugin» прямо сказано:

> **This repo is the market app, not the catalog.** The plugin list comes from the curated
> [awesome-dsh-plugin](https://github.com/awesome-dsh-plugin/awesome-dsh-plugin) registry — to get
> your plugin listed in the market, open a PR **there** (one entry in the list; the site and this
> market pick it up automatically, usually within a day).

То есть: PR в <https://github.com/awesome-dsh-plugin/awesome-dsh-plugin>, **одна запись**, не в
dsh-market.

### 5.2. Формат записи (актуальный)

`README.md` каталога генерируется из данных; вручную его не редактируют. Современная форма
(см. `contributing.md`): PR добавляет **один файл** `data/plugins/<owner>__<repo>.yml`:

```yaml
url: https://github.com/DrMaks22/dsh-tinyasr
name: DrMaks22/dsh-tinyasr
category: voice
description:
  en: Offline Russian and English dictation for DeepSeek Harness through the local tinyasr recognizer. Other CIS languages can be added later.
```

Обязательные поля:

- `url` — адрес репозитория ровно как на GitHub; для monorepo — ссылка на подкаталог;
- `name` — текст ссылки; для нового репозитория `owner/repo`, для подпакета monorepo
  `owner/repo#subname`;
- `category` — одна из: `agi ui usage theme model identity session memory tools wsl browser vision
  voice docs skill workflow git notify dev security remote market fun`; для нас — `voice`
  (Voice & Audio);
- `description.en` — одна строка, заканчивается точкой, без маркетинговых слов; если в описании
  есть `: ` (двоеточие с пробелом), значение нужно взять в кавычки, иначе YAML сломается.

Необязательные поля:

- `icon:` — растровый файл (png/jpg/jpeg/webp) на GitHub:
  `https://raw.githubusercontent.com/DrMaks22/dsh-tinyasr/main/icon.png`; SVG и сторонние
  хостинги не принимаются, размер карточки ~96 px (наш PNG 256×256 подходит);
- `tarball:` — prebuilt `.tgz` из GitHub Release, если установка из исходников невозможна или
  нежелательна. У нас npm-публикация предпочтительнее; поле не требуется.

Комментарии в YAML запрещены: всё, что написано, станет данными. Файл не должен менять чужие
записи; PR может добавлять не более 3 записей. Готовый файл — в `docs/market-entry.md` этого
пакета.

### 5.3. Что проверит CI и ревьюер

CI: имя файла соответствует `url` (`owner__repo.yml`), `url` — `https://github.com/owner/repo`,
`category` из списка, `description.en` присутствует и однострочен, `icon`/`tarball` хостятся на
GitHub, в репозитории есть `dsh.bundle`, репозиторий старше 1 суток, проходит `awesome-lint`.
Ревьюер читает код и сверяет описание с фактическим поведением: не завышайте («46 инструментов»,
которых нет, — типовая причина отказа). Категория, выбранная неточно, не повод для отказа — её
поправят.

### 5.4. Автоматическое появление в dshmarket и Discover

- dshmarket читает каталог live: `https://awesome-dsh-plugin.com/plugins.json` (источник —
  awesome-dsh-plugin, обновляется CI; см. README dshmarket). После merge запись появляется в
  маркете и на сайте обычно в течение суток; для npm-пакета автоматически подтягивается
  download-статистика, но только если `repository` в опубликованном `package.json` указывает на
  тот самый GitHub-репозиторий (у нас так и есть).
- Для встроенной вкладки **Discover** каталог дополнительно публикуется как индекс формата 1:
  `https://cdn.jsdelivr.net/npm/dsh-plugin-catalog/index.json`. Формат описан в документации DSH
  `$DSH_INSTALL_DIR/docs/user/guide/plugin-market.md`: `format: 1`, `title`, массив `plugins`, у
  каждого — `name`, `versions[]` с `version`, `publishTimestamp`, `source: {type: "npm"}`,
  опционально `engines.dsh`. Пример записи в живом индексе:

  ```json
  {
    "name": "dsh-mobile-plugin",
    "title": "WNLUO/dsh-mobile-plugin",
    "description": { "en": "…", "zh": "…" },
    "homepage": "https://awesome-dsh-plugin.com/p/WNLUO/dsh-mobile-plugin/",
    "repository": { "url": "https://github.com/WNLUO/dsh-mobile-plugin" },
    "metadata": { "category": "remote" },
    "versions": [
      { "version": "0.5.162", "publishTimestamp": 1796423318, "source": { "type": "npm" }, "engines": { "dsh": ">=0.2.0-0" } }
    ]
  }
  ```

  Ничего вручную создавать не нужно: индексирование идёт из того же каталога. Страница плагина на
  сайте каталога формируется как `https://awesome-dsh-plugin.com/p/<owner>/<repo>/`.

### 5.5. Порядок действий

1. Опубликовать npm-пакет и убедиться, что `dist-tags.latest` = 1.3.0 и tarball скачивается.
2. Создать публичный GitHub-репозиторий, добавить topic `dsh-plugin`, дождаться возраста ≥ 1 дня.
3. Сделать fork `awesome-dsh-plugin`, положить `data/plugins/DrMaks22__dsh-tinyasr.yml`.
4. Открыть PR с одной записью; дождаться зелёного CI; ответить на замечания.
5. После merge — проверить `plugins.json` каталога и страницу плагина; dshmarket подхватит запись
   сам, обновлять ничего не нужно.

## 6. Публичные и закрытые плагины одновременно

Один и тот же автор может вести и открытые, и закрытые плагины. Разделяйте их явно.

### Открытые

- Публичный GitHub-репозиторий + публикация в npm + одна запись в awesome-dsh-plugin.
- Лицензия — GPL-3.0-or-later (как здесь), MIT или Apache-2.0; файл `LICENSE` обязателен.
- Имя пакета = имя репозитория (`dsh-<name>`); scoped-имя `@org/dsh-<name>` тоже допустимо, но
  публикуйте его с `--access public`.
- Тег `vX.Y.Z` + GitHub Release — на него ссылаются README и запись каталога.

### Закрытые

- Приватный GitHub-репозиторий (или вообще локальная папка) и установка из локального каталога
  или приватного `.tgz`: `dsh plugin --profile <profile> add ./closed-plugin` либо
  `plugin_manager` `install_bundle`.
- `private: true` в `package.json` — теперь это защита от случайной публикации, а не помеха.
- Публичный каталог такой плагин **не примет**: `url` записи обязан быть публичным
  `https://github.com/...`, а CI читает `package.json` и код репозитория.
- Приватный npm-registry (GitHub Packages, Verdaccio и т. п.) возможен, но тогда пользователи
  должны быть настроены на этот registry; для нескольких человек проще локальный каталог/архив.
- Юридическая осторожность: tinyasr и его модели — GPL-3.0. Плагин запускает `tinyasr-cli`
  отдельным процессом и не перераспространяет бинарник/модели. Если вы начнёте поставлять
  GPL-бинарник или модели вместе с закрытым продуктом, обязательства GPL по исходному коду
  tinyasr возникнут независимо от лицензии вашего собственного кода. Это не юридическая
  консультация — для коммерческого закрытого продукта согласуйте схему с юристом.

### Рекомендуемая раскладка GitHub

- Отдельный аккаунт/организация под плагины (например, `DrMaks22` сейчас; при росте — организация
  `dsh-plugins`), чтобы личные репозитории не смешивались с продуктовыми.
- Один репозиторий — один плагин, имя `dsh-<name>`; либо monorepo `dsh-plugins` с
  `packages/dsh-<name>`, где каждый подпакет объявляет свой `dsh.bundle`. Для monorepo запись
  каталога указывает на подкаталог (`.../tree/main/packages/dsh-tinyasr`), `name` —
  `owner/repo#dsh-tinyasr`, файл — `owner__repo--packages-dsh-tinyasr.yml`.
- README-индекс: профиль организации или отдельный репозиторий `dsh-plugins` со списком всех
  плагинов: название, одна строка описания, статус (Open / Closed), ссылка на npm и на
  установку. Это удобнее, чем искать по аккаунту.
- Для закрытых проектов не публикуйте их названия в публичном индексе и не смешивайте с открытым
  npm-scope; при необходимости используйте отдельный аккаунт.

## 7. Настройка GitHub-аккаунта и автоматизация

### Аккаунт и доступ

- Включите 2FA (TOTP или security key) и сохраните recovery-коды; без 2FA публикация в npm с
  `auth-and-writes` всё равно потребует код.
- PAT: classic-токен со scope `repo` и `workflow` (последний нужен, если workflow-файлы пушатся
  токеном); fine-grained — Contents (R/W), Actions (R/W), Metadata (R). Срок — минимальный,
  хранить в keychain/менеджере секретов, не в репозитории и не в `package.json`.
- SSH-ключ: на этой машине уже есть `~/.ssh/id_ed25519.pub`; можно переиспользовать или создать
  отдельный `ssh-keygen -t ed25519 -C "dsh-tinyasr"`, добавить в GitHub и проверить
  `ssh -T git@github.com`. Подпись коммитов/тегов (SSH signing) полезна для релизов.

### Автоматизация релиза

Минимально: тег `v1.3.0` и GitHub Release с заметками из `CHANGELOG.md` (команды в разделе 2).
Опционально — workflow публикации по тегу:

```yaml
# .github/workflows/publish.yml
name: publish
on:
  push:
    tags: ['v*']
permissions:
  contents: read
  id-token: write        # npm trusted publishing / provenance
jobs:
  publish:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 22
          registry-url: https://registry.npmjs.org
      - run: npm publish --provenance --access public
        env:
          NODE_AUTH_TOKEN: ${{ secrets.NPM_TOKEN }}
```

Варианты: `NPM_TOKEN` (granular token с правом publish на пакет) или npm trusted publishing через
OIDC (`id-token: write`), тогда токен не нужен. Если не хотите автоматизировать npm, приложите к
GitHub Release tarball `npm pack` и укажите его в записи каталога полем `tarball:`.

### Как не утечь секретам и путям

- Перед коммитом: `git status`, `git diff --cached`; ищите `/Users/`, `token`, `sk-`, `ghp_`,
  `npm_`, абсолютные пути.
- `npm pack --dry-run` и `tar -tzf` перед публикацией: проверьте, что в пакете нет `data/`,
  `corpus/`, `settings.json`, `client.log`, `node_modules`.
- Не копируйте конфигурацию профиля `~/.dsh/profiles/desktop` в репозиторий: там настройки
  подключений и credentials.
- В `package.json` не должно быть путей к моделям, токенов, e-mail-ов и username-ов, кроме
  публичных `repository`/`homepage`/`bugs`.
- `cordis.patch.yml` в публикуемом пакете — только заглушки (раздел 1). Реальные пути
  пользователь задаёт в своём профиле; DSH применяет строку патча, **заменяя `config` целиком**,
  поэтому в переопределении нужно перечислить все ключи строки.
- Включите secret scanning / push protection в настройках GitHub-репозитория.

## 8. Источники (открывались при подготовке)

- Полный текст GPL-3.0: <https://www.gnu.org/licenses/gpl-3.0.txt> — сохранён как `LICENSE`
  (побайтово, 35 149 байт, md5 `1ebbd3e34237af26da5dc08a4e440464`).
- Каталог плагинов, README: <https://raw.githubusercontent.com/awesome-dsh-plugin/awesome-dsh-plugin/main/README.md>,
  правила приёма: <https://raw.githubusercontent.com/awesome-dsh-plugin/awesome-dsh-plugin/main/contributing.md>
  (формат `data/plugins/*.yml`, требования к репозиторию, иконка/скриншоты, npm, CI).
- Репозиторий каталога: <https://github.com/awesome-dsh-plugin/awesome-dsh-plugin>.
- dshmarket, раздел «Submit your plugin» (локальный README установленного пакета
  `~/.dsh/profiles/desktop/node_modules/dshmarket/README.md`), публичный репозиторий:
  <https://github.com/dsh-market/dsh-market>; сайт: <https://dshmarket.com>.
- Живой индекс формата 1 (пример структуры): <https://cdn.jsdelivr.net/npm/dsh-plugin-catalog/index.json>;
  каталог маркета: <https://awesome-dsh-plugin.com/plugins.json>.
- Документация установленного DSH: `$DSH_INSTALL_DIR/docs/user/develop/basic/publish.md`
  (бандл, `engines.dsh`, установка из npm/архива), `$DSH_INSTALL_DIR/docs/user/guide/plugin-market.md`
  (формат индекса), `$DSH_INSTALL_DIR/docs/user/develop/...` (Skill `dsh-doc`, `host-plugin.md` —
  манифест бандла, иконки, `files`, установка).
- tinyasr: <https://github.com/dkaraush/tinyasr> (GPL-3.0).

## English checklist

1. **Repository:** create a public GitHub repo `dsh-tinyasr`; add the `dsh-plugin` topic; keep
   `dsh.bundle` in `package.json`; wait ≥ 1 day before submitting to the catalog.
2. **License:** GPL-3.0-or-later for this plugin; `LICENSE` is the canonical GPL-3.0 text. tinyasr
   and its models are GPL-3.0 and are not redistributed here.
3. **No local paths:** publish `cordis.patch.yml` with `/ABSOLUTE/PATH/TO/...` placeholders only;
   users set real `binary`, `model` and `vad` paths in their profile patch (a row override replaces
   the whole `config`). Never ship `data/`, audio, transcripts or tokens.
4. **npm:** `npm login`, confirm the name is free (`npm view dsh-tinyasr version` returned 404 on
   2026-12-05), keep `files` runtime-only, remove `private: true`, `npm pack --dry-run`,
   `npm publish --access public`, then verify `dist-tags.latest` and that the tarball downloads.
   `engines.dsh` is recommended but optional; add it once the minimum host version is verified.
5. **Catalog:** PR **one** file `data/plugins/DrMaks22__dsh-tinyasr.yml` (url, name,
   `category: voice`, `description.en`, optional GitHub-hosted `icon` PNG) to
   awesome-dsh-plugin/awesome-dsh-plugin. Do not edit its generated README; do not PR the market
   app. dshmarket picks the entry up automatically (usually within a day).
6. **Open vs closed:** public repos + npm + catalog entry for open plugins; private repos/local
   folders/private tarballs for closed ones, which cannot be listed in the public catalog. Use a
   dedicated GitHub org/README index to keep both worlds apart.
7. **Hygiene:** 2FA, minimal PAT (`repo`, `workflow`), SSH key, tag → GitHub Release, optional
   tag-triggered npm publish workflow, secret scanning, and a `git status` / `npm pack` review
   before every publish.
