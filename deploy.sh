#!/bin/bash
# ============================================================
# Zupp — Script de Deploy Automático para AWS EC2 (Ubuntu)
# CNPJ: 34.930.538/0001-17 — Zupp Tecnologia e Transporte Ltda.
# Uso: bash deploy.sh
# ============================================================

set -e

RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
CYAN='\033[0;36m'
NC='\033[0m'

log()    { echo -e "${GREEN}[✓] $1${NC}"; }
warn()   { echo -e "${YELLOW}[!] $1${NC}"; }
info()   { echo -e "${CYAN}[→] $1${NC}"; }
error()  { echo -e "${RED}[✗] $1${NC}"; exit 1; }

echo ""
echo -e "${CYAN}=============================================="
echo -e "  🚖 Zupp — Deploy AWS EC2"
echo -e "  Zupp Tecnologia e Transporte Ltda."
echo -e "==============================================${NC}"
echo ""

# ── 1. Variáveis de configuração ──────────────────────────────
GIT_REPO="${GIT_REPO:-}"          # Ex: https://github.com/seunome/zupp.git
APP_DIR="/home/ubuntu/zupp"
NODE_VERSION="20"
APP_PORT="5000"

# ── 2. Verificar se está rodando como root ou ubuntu ──────────
if [[ $EUID -eq 0 ]]; then
  warn "Rodando como root. Recomendado rodar como usuário 'ubuntu'."
fi

# ── 3. Atualizar sistema ──────────────────────────────────────
info "Atualizando pacotes do sistema..."
sudo apt-get update -y -qq
sudo apt-get upgrade -y -qq
log "Sistema atualizado"

# ── 4. Instalar dependências base ─────────────────────────────
info "Instalando dependências base (curl, git, nginx, certbot)..."
sudo apt-get install -y -qq curl git nginx certbot python3-certbot-nginx ufw
log "Dependências instaladas"

# ── 5. Instalar Node.js ───────────────────────────────────────
if ! command -v node &> /dev/null; then
  info "Instalando Node.js $NODE_VERSION..."
  curl -fsSL https://deb.nodesource.com/setup_${NODE_VERSION}.x | sudo -E bash -
  sudo apt-get install -y nodejs
  log "Node.js $(node --version) instalado"
else
  log "Node.js já instalado: $(node --version)"
fi

# ── 6. Instalar PM2 (gerenciador de processos) ────────────────
if ! command -v pm2 &> /dev/null; then
  info "Instalando PM2..."
  sudo npm install -g pm2
  log "PM2 instalado"
else
  log "PM2 já instalado"
fi

# ── 7. Clonar ou atualizar código ─────────────────────────────
if [[ -z "$GIT_REPO" ]]; then
  warn "GIT_REPO não definido. Pulando clone do repositório."
  warn "Para clonar: export GIT_REPO=https://github.com/seunome/zupp.git && bash deploy.sh"
else
  if [[ -d "$APP_DIR" ]]; then
    info "Atualizando código existente em $APP_DIR..."
    cd "$APP_DIR"
    git pull origin main
  else
    info "Clonando repositório em $APP_DIR..."
    git clone "$GIT_REPO" "$APP_DIR"
    cd "$APP_DIR"
  fi
  log "Código atualizado"
fi

# ── 8. Configurar variáveis de ambiente ───────────────────────
if [[ -f "$APP_DIR/.env" ]]; then
  log ".env já existe — mantendo configurações"
else
  info "Criando arquivo .env..."
  cat > "$APP_DIR/.env" <<EOF
# ── Banco de Dados (AWS RDS PostgreSQL) ──
DATABASE_URL=postgresql://zupp_user:SENHA@seu-rds.amazonaws.com:5432/zupp_db

# ── Redis (AWS ElastiCache) ──
REDIS_URL=redis://seu-elasticache.cache.amazonaws.com:6379

# ── AWS SQS ──
AWS_ACCESS_KEY_ID=SUA_ACCESS_KEY
AWS_SECRET_ACCESS_KEY=SUA_SECRET_KEY
AWS_REGION=sa-east-1
SQS_QUEUE_URL=https://sqs.sa-east-1.amazonaws.com/123456789/zupp-rides.fifo

# ── App ──
NODE_ENV=production
PORT=5000
SESSION_SECRET=$(openssl rand -base64 32)
ADMIN_ZONE_CODE=$(openssl rand -base64 16 | tr -dc 'A-Z0-9' | head -c 8)
EOF
  warn "ATENÇÃO: Edite $APP_DIR/.env com suas credenciais reais antes de continuar!"
  warn "Use: nano $APP_DIR/.env"
fi

# ── 9. Instalar dependências Node e fazer build ───────────────
if [[ -d "$APP_DIR" ]]; then
  info "Instalando dependências npm..."
  cd "$APP_DIR"
  npm install --production=false
  log "Dependências instaladas"

  info "Fazendo build de produção..."
  npm run build
  log "Build concluído"

  # ── 10. Rodar migrações do banco ──────────────────────────
  info "Rodando migrações do banco de dados..."
  npm run db:push || warn "Migrações falharam — verifique DATABASE_URL no .env"

  # ── 11. Iniciar com PM2 ───────────────────────────────────
  info "Iniciando Zupp com PM2..."
  pm2 delete zupp 2>/dev/null || true
  pm2 start npm --name "zupp" -- run start
  pm2 save
  sudo env PATH=$PATH:/usr/bin pm2 startup systemd -u ubuntu --hp /home/ubuntu
  log "Zupp rodando com PM2"
fi

# ── 12. Configurar Nginx como reverse proxy ───────────────────
info "Configurando Nginx..."
sudo tee /etc/nginx/sites-available/zupp > /dev/null <<'NGINX'
server {
    listen 80;
    server_name _;

    # WebSocket support (tempo real)
    location /ws {
        proxy_pass http://localhost:5000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host $host;
        proxy_read_timeout 86400;
    }

    location / {
        proxy_pass http://localhost:5000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_cache_bypass $http_upgrade;
    }

    # Tamanho máximo de upload (fotos de documentos)
    client_max_body_size 50M;
}
NGINX

sudo ln -sf /etc/nginx/sites-available/zupp /etc/nginx/sites-enabled/
sudo rm -f /etc/nginx/sites-enabled/default
sudo nginx -t && sudo systemctl reload nginx
log "Nginx configurado"

# ── 13. Configurar Firewall (UFW) ─────────────────────────────
info "Configurando firewall..."
sudo ufw allow OpenSSH
sudo ufw allow 'Nginx Full'
sudo ufw --force enable
log "Firewall configurado (portas 22, 80, 443 abertas)"

# ── 14. SSL com Certbot (opcional) ────────────────────────────
echo ""
warn "Para ativar SSL (HTTPS), rode após apontar seu domínio:"
echo -e "  ${CYAN}sudo certbot --nginx -d seudominio.com.br${NC}"
echo ""

# ── 15. Status final ──────────────────────────────────────────
echo ""
echo -e "${GREEN}=============================================="
echo -e "  🚖 Zupp deploy concluído!"
echo -e "==============================================${NC}"
echo ""
echo -e "  Status PM2:     ${CYAN}pm2 status${NC}"
echo -e "  Logs da app:    ${CYAN}pm2 logs zupp${NC}"
echo -e "  Reiniciar app:  ${CYAN}pm2 restart zupp${NC}"
echo -e "  Logs Nginx:     ${CYAN}sudo tail -f /var/log/nginx/error.log${NC}"
echo ""

IP=$(curl -s http://checkip.amazonaws.com 2>/dev/null || echo "SEU_IP_EC2")
echo -e "  Acesse agora:   ${CYAN}http://${IP}${NC}"
echo ""
