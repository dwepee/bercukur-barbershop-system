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

func AuthMiddleware() gin.HandlerFunc {
	return func(c *gin.Context) {
		authHeader := strings.TrimSpace(c.GetHeader("Authorization"))
		if authHeader == "" {
			utils.ErrorJSON(c, http.StatusUnauthorized, "Token autentikasi diperlukan", "UNAUTHORIZED")
			c.Abort()
			return
		}

		parts := strings.SplitN(authHeader, " ", 2)
		if len(parts) != 2 || !strings.EqualFold(parts[0], "Bearer") || strings.TrimSpace(parts[1]) == "" {
			utils.ErrorJSON(c, http.StatusUnauthorized, "Format header Authorization harus Bearer <token>", "INVALID_TOKEN_FORMAT")
			c.Abort()
			return
		}

		secret := os.Getenv("JWT_SECRET")
		if secret == "" {
			secret = "bercukur_super_secret_key_2026"
		}

		token, err := jwt.Parse(strings.TrimSpace(parts[1]), func(token *jwt.Token) (interface{}, error) {
			if _, ok := token.Method.(*jwt.SigningMethodHMAC); !ok {
				return nil, jwt.ErrSignatureInvalid
			}
			return []byte(secret), nil
		})
		if err != nil || !token.Valid {
			utils.ErrorJSON(c, http.StatusUnauthorized, "Token tidak valid atau sudah kedaluwarsa", "INVALID_TOKEN")
			c.Abort()
			return
		}

		claims, ok := token.Claims.(jwt.MapClaims)
		if !ok {
			utils.ErrorJSON(c, http.StatusUnauthorized, "Klaim token tidak valid", "INVALID_TOKEN")
			c.Abort()
			return
		}

		rawUserID, _ := claims["user_id"].(string)
		if strings.TrimSpace(rawUserID) == "" {
			if v, ok := claims["sub"].(string); ok {
				rawUserID = v
			}
		}
		role, _ := claims["role"].(string)

		userID, err := uuid.Parse(strings.TrimSpace(rawUserID))
		if err != nil || userID == uuid.Nil || strings.TrimSpace(role) == "" {
			utils.ErrorJSON(c, http.StatusUnauthorized, "Data identitas pada token tidak lengkap", "INVALID_TOKEN")
			c.Abort()
			return
		}

		c.Set("user_id", userID)
		c.Set("role", role)
		c.Next()
	}
}

func RequireRoles(roles ...string) gin.HandlerFunc {
	allowed := make(map[string]struct{}, len(roles))
	for _, r := range roles {
		allowed[r] = struct{}{}
	}

	return func(c *gin.Context) {
		roleVal, exists := c.Get("role")
		role, ok := roleVal.(string)
		if !exists || !ok || role == "" {
			utils.ErrorJSON(c, http.StatusForbidden, "Peran pengguna tidak ditemukan", "FORBIDDEN")
			c.Abort()
			return
		}

		if _, permitted := allowed[role]; !permitted {
			utils.ErrorJSON(c, http.StatusForbidden, "Anda tidak memiliki akses ke resource ini", "FORBIDDEN")
			c.Abort()
			return
		}

		c.Next()
	}
}