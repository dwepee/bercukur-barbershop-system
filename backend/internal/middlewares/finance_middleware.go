package middlewares

import (
	"net/http"
	"os"
	"strings"

	"bercukur-api/internal/utils"

	"github.com/gin-gonic/gin"
	"github.com/golang-jwt/jwt/v5"
	"github.com/google/uuid"
)

func FinanceAuthMiddleware() gin.HandlerFunc {
	return func(c *gin.Context) {
		rawToken := strings.TrimSpace(c.GetHeader("X-Finance-Token"))
		if rawToken != "" {
			if parts := strings.SplitN(rawToken, " ", 2); len(parts) == 2 && strings.EqualFold(parts[0], "Bearer") {
				rawToken = strings.TrimSpace(parts[1])
			}
		} else {
			authHeader := strings.TrimSpace(c.GetHeader("Authorization"))
			if authHeader == "" {
				utils.ErrorJSON(c, http.StatusUnauthorized, "Token keuangan owner diperlukan", "FINANCE_AUTH_REQUIRED")
				c.Abort()
				return
			}

			parts := strings.SplitN(authHeader, " ", 2)
			if len(parts) != 2 || !strings.EqualFold(parts[0], "Bearer") || strings.TrimSpace(parts[1]) == "" {
				utils.ErrorJSON(c, http.StatusUnauthorized, "Format header Authorization harus Bearer <finance_token>", "INVALID_TOKEN_FORMAT")
				c.Abort()
				return
			}
			rawToken = strings.TrimSpace(parts[1])
		}

		if rawToken == "" {
			utils.ErrorJSON(c, http.StatusUnauthorized, "Token keuangan owner diperlukan", "FINANCE_AUTH_REQUIRED")
			c.Abort()
			return
		}

		secret := os.Getenv("JWT_SECRET")
		if secret == "" {
			secret = "bercukur_super_secret_key_2026"
		}

		token, err := jwt.Parse(rawToken, func(token *jwt.Token) (interface{}, error) {
			if _, ok := token.Method.(*jwt.SigningMethodHMAC); !ok {
				return nil, jwt.ErrSignatureInvalid
			}
			return []byte(secret), nil
		})
		if err != nil || !token.Valid {
			utils.ErrorJSON(c, http.StatusUnauthorized, "Finance token tidak valid atau sudah kedaluwarsa", "INVALID_FINANCE_TOKEN")
			c.Abort()
			return
		}

		claims, ok := token.Claims.(jwt.MapClaims)
		if !ok {
			utils.ErrorJSON(c, http.StatusUnauthorized, "Klaim finance token tidak valid", "INVALID_FINANCE_TOKEN")
			c.Abort()
			return
		}

		purpose, _ := claims["purpose"].(string)
		role, _ := claims["role"].(string)
		subStr, _ := claims["sub"].(string)

		if purpose != "owner_finance" || role != "owner" {
			utils.ErrorJSON(c, http.StatusForbidden, "Token bukan token otorisasi keuangan owner", "FORBIDDEN_FINANCE_TOKEN")
			c.Abort()
			return
		}

		tokenUserID, err := uuid.Parse(subStr)
		if err != nil || tokenUserID == uuid.Nil {
			utils.ErrorJSON(c, http.StatusUnauthorized, "Identitas user pada finance token tidak valid", "INVALID_FINANCE_TOKEN")
			c.Abort()
			return
		}

		if ctxUserIDVal, exists := c.Get("user_id"); exists {
			if ctxUserID, ok := ctxUserIDVal.(uuid.UUID); ok && ctxUserID != tokenUserID {
				utils.ErrorJSON(c, http.StatusForbidden, "Finance token tidak sesuai dengan sesi owner aktif", "FINANCE_USER_MISMATCH")
				c.Abort()
				return
			}
		}

		c.Set("finance_verified", true)
		c.Next()
	}
}