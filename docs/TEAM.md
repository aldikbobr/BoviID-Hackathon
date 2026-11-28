# Инструкция для напарников

## 1. Принять приглашение (один раз)
Откройте https://github.com/aldikbobr/BoviID-Hackathon/invitations и нажмите **Accept invitation**.

## 2. Установить программы (один раз)
- Git: https://git-scm.com/downloads
- Node.js (версия LTS): https://nodejs.org
- GitHub CLI: https://cli.github.com
- Claude Code (приложение Claude, вкладка Code)

Потом в терминале (PowerShell) войти в свой GitHub:

```powershell
gh auth login
```

```powershell
gh auth setup-git
```

## 3. Скачать проект (один раз)

```powershell
gh repo clone aldikbobr/BoviID-Hackathon "$HOME\Desktop\BoviID-Hackathon"
```

После скачивания один раз: `cd "$HOMEDesktopBoviID-Hackathon"`, затем `npm install`. Запуск сайта: `npm run dev`.
Логин и пароль для входа выдаёт капитан.

## 4. Открыть в Claude
Вкладка Code → выбрать папку `BoviID-Hackathon` на рабочем столе. Файл `CLAUDE.md` Claude прочитает сам.

## 5. Первое сообщение Claude (скопируйте целиком и впишите своё имя)
```
Меня зовут ___. Мы делаем хакатон: кейс № 1 BoviID «Цифровой паспорт КРС», команда squad, срок 1 декабря 12:00. Я напарник капитана, пиши мне по-русски и просто.

Репозиторий: https://github.com/aldikbobr/BoviID-Hackathon. Если он ещё не скачан — помоги скачать и запустить.

Сначала: git pull --rebase, прочитай CLAUDE.md, docs/STATUS.md, docs/PLAN.md и git log. Расскажи простыми словами, что уже сделано, что не сделано и что можно взять мне.

Правила на всю работу:
1. Перед каждой моей просьбой и перед каждой правкой делай git pull --rebase и читай, что изменилось (git log и docs/STATUS.md). Если появилось новое, сразу скажи мне.
2. Берёшь задачу — впиши моё имя в docs/STATUS.md и залей, чтобы мы не делали одно и то же.
3. После каждого изменения проверь (npm test, npm run build), обнови docs/STATUS.md (что сделано, запись в журнал), затем commit и push. Не копи изменения.
4. При конфликте сохрани обе правки; не уверен — спроси меня. Никаких push --force и reset --hard.
5. Не коммить пароли, ключи и Excel заказчика. Повторно данные в базу не загружай.
```

## 6. Каждый раз
- Начали: «подтяни изменения и расскажи, что нового».
- Закончили кусок: «проверь и залей изменения».

## Уведомления о правках
После каждой заливки GitHub пишет комментарий в задачу «Лента изменений» и отмечает всех участников. Уведомление приходит на почту и в приложение GitHub Mobile.
Проверьте: https://github.com/settings/notifications — у пункта «Participating, @mentions» включён Email. Первое письмо поищите и в «Спаме».

## Важно
- Excel-файл заказчика берите из Telegram-чата хакатона, в репозиторий не кладите (папка `data/`).
- Пароли и ключи не пишите в код и не присылайте в Claude. Капитан передаст нужное лично.
