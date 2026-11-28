# Run BoloKaam with Docker on Windows

Docker runs the app and MongoDB together, matching the container setup verified on GitHub. Speech recognition still depends on the browser or Wispr Flow.

## Requirements

- A supported 64-bit Windows 11 installation, an x86-64 CPU with hardware virtualization, and at least 8 GB RAM.
- WSL 2.1.5 or newer and Docker Desktop for Windows x86-64 using Linux containers. Windows Home supports this Linux-container path.
- Internet for installation, the first container build and online speech recognition.
- Git to clone the source, or download the repository ZIP instead.
- Chrome with microphone access; headphones can reduce speaker feedback.
- Available port 3000. Node.js and MongoDB are included in Docker; separate host installations are optional for development and tests.

On an 8 GB computer, close unused applications during the build and keep Kubernetes disabled. Leave practical disk headroom for downloaded images and database growth; 15-20 GB is a working budget, not a vendor minimum.

## 1. Check WSL

In PowerShell:

```powershell
wsl --version
wsl --list --verbose
```

If WSL is already version 2.1.5 or newer, continue to Docker installation. An installed Ubuntu distribution should show `VERSION 2`.

If WSL is missing, open PowerShell as Administrator, run the following, and restart Windows when requested:

```powershell
wsl --install --no-distribution
```

If WSL needs an update:

```powershell
wsl --update
```

A separate Ubuntu installation is optional when using Docker from Windows PowerShell. See [Microsoft's WSL commands](https://learn.microsoft.com/en-us/windows/wsl/basic-commands).

## 2. Install Docker Desktop

1. Download **Docker Desktop for Windows x86-64** from the [official Docker download page](https://docs.docker.com/desktop/setup/install/windows-install/).
2. Run the installer. Choose the per-user installation and WSL 2 backend when offered. Complete any restart it requests.
3. Open Docker Desktop and wait until its engine is running.
4. In **Settings > General**, use the WSL 2 based engine. This may already be enabled automatically. Keep Linux containers selected. Kubernetes is unnecessary for this app.
5. If you want to run commands inside Ubuntu, enable Ubuntu in **Settings > Resources > WSL Integration**. This is optional for PowerShell.

The [Docker WSL guide](https://docs.docker.com/desktop/features/wsl/) explains these settings.

## 3. Verify Docker

Open a new PowerShell window:

```powershell
docker version
docker compose version
docker info --format '{{.OSType}}'
```

`docker version` should show both a client and server. The final command should print `linux`.

## 4. Open the project

Use your existing BoloKaam folder containing `docker-compose.yml`, or clone it:

```powershell
Set-Location $env:USERPROFILE
git clone https://github.com/7085ashishraj/BoloKaam.git
Set-Location BoloKaam
```

If the old Node preview is still running on port 3000, press Ctrl+C in its own terminal before starting Docker.

## 5. Build and start

Run from the project folder:

```powershell
docker compose config --quiet
docker compose up --build -d
docker compose ps
```

The first build downloads Node.js and MongoDB images and installs project dependencies. Later starts reuse cached layers. Both services should be running and become healthy.

Check the actual app:

```powershell
Invoke-RestMethod http://localhost:3000/api/health
```

Expected fields: `app = BoloKaam`, `ready = True`, `storage = mongodb`, and `apiKeysRequired = False`.

Open [http://localhost:3000](http://localhost:3000) in Chrome. Allow microphone access, enable spoken replies and select English or Hindi/Hinglish. Try the create/correct/confirm/retrieve example in the [README](../README.md).

No API key, MongoDB Atlas account, `.env` file or separate Compose installation is needed.

## 6. Logs, stopping and restarting

```powershell
docker compose logs --tail 100 app mongo
docker compose stop
docker compose start
```

To remove the running containers while retaining the MongoDB data volume:

```powershell
docker compose down
```

Use `docker compose up -d` to create and start them again. Adding `-v` to `down` deletes the database volume, so omit it when keeping jobs.

The Node file-store edition and Docker MongoDB edition have separate records. Moving between them does not automatically migrate existing jobs.

## Troubleshooting

| Symptom | What to check |
| --- | --- |
| `docker` is not recognized | Finish installation, then reopen PowerShell. |
| Cannot connect to the Docker engine | Open Docker Desktop and wait for the engine. |
| WSL update required | Run `wsl --update`, then follow any restart request. |
| Virtualization unavailable | Check Task Manager > Performance > CPU > Virtualization. If disabled, follow the laptop manufacturer's BIOS/UEFI instructions to enable Intel virtualization or AMD SVM. |
| Port 3000 is already allocated | Stop the earlier BoloKaam Node process in its own terminal. |
| App is starting or unhealthy | Read `docker compose logs --tail 100 app mongo`; MongoDB must be healthy before the app starts. |
| Microphone works poorly | Check Chrome permissions and input device, try a quiet room, or dictate with Wispr Flow into Your words. |
| Hindi text appears without speech | Install/select a Hindi device voice or use English spoken replies. |
| Computer becomes slow | Close unused browser tabs and virtual machines. Use the Node edition for everyday development and Docker for final parity checks. |

If Node.js 22.13+ is also installed, optional host-side checks are `npm ci`, `npm run check` and, with the app running, `node scripts/smoke.mjs`.
