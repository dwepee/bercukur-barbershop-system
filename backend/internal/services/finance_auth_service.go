package services

import (
	"errors"
	"os"
	"strings"
	"time"

	"bercukur-api/internal/models"

	"github.com/golang-jwt/jwt/v5"
	"github.com/google/uuid"
	"golang.org/x/crypto/bcrypt"
	"gorm.io/gorm"
)

type FinanceAuthService struct {
	db *gorm.DB
}

func NewFinanceAuthService(db *gorm.DB) *FinanceAuthService {
	return &FinanceAuthService{db: db}
}

type FinanceAuthStatus struct {
	IsConfigured bool       `json:"is_configured"`
	UpdatedAt    *time.Time `json:"updated_at,omitempty"`
}

type FinanceTokenResult struct {
	FinanceToken string `json:"finance_token"`
	ExpiresInSec int64  `json:"expires_in_seconds"`
}

func (s *FinanceAuthService) ensureOwner(userID uuid.UUID) (*models.User, error) {
	var user models.User
	if err := s.db.First(&user, "id = ?", userID).Error; err != nil {
		return nil, errors.New("USER_NOT_FOUND")
	}
	if user.Role != "owner" || !user.IsActive {
		return nil, errors.New("FORBIDDEN_OWNER_ONLY")
	}
	return &user, nil
}

func (s *FinanceAuthService) GetStatus(userID uuid.UUID) (*FinanceAuthStatus, error) {
	if _, err := s.ensureOwner(userID); err != nil {
		return nil, err
	}

	var auth models.OwnerFinanceAuth
	err := s.db.First(&auth, "user_id = ?", userID).Error
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return &FinanceAuthStatus{IsConfigured: false}, nil
	}
	if err != nil {
		return nil, err
	}

	return &FinanceAuthStatus{
		IsConfigured: true,
		UpdatedAt:    &auth.UpdatedAt,
	}, nil
}

func (s *FinanceAuthService) SetupPassword(userID uuid.UUID, password string) error {
	if _, err := s.ensureOwner(userID); err != nil {
		return err
	}

	cleanPass := strings.TrimSpace(password)
	if len(cleanPass) < 6 {
		return errors.New("WEAK_FINANCE_PASSWORD")
	}

	var existing models.OwnerFinanceAuth
	err := s.db.First(&existing, "user_id = ?", userID).Error
	if err == nil {
		return errors.New("FINANCE_PASSWORD_ALREADY_SET")
	}
	if !errors.Is(err, gorm.ErrRecordNotFound) {
		return err
	}

	hashed, err := bcrypt.GenerateFromPassword([]byte(cleanPass), bcrypt.DefaultCost)
	if err != nil {
		return err
	}

	record := models.OwnerFinanceAuth{
		UserID:       userID,
		PasswordHash: string(hashed),
	}
	return s.db.Create(&record).Error
}

func (s *FinanceAuthService) ChangePassword(userID uuid.UUID, currentPassword, newPassword string) error {
	if _, err := s.ensureOwner(userID); err != nil {
		return err
	}

	cleanNew := strings.TrimSpace(newPassword)
	if len(cleanNew) < 6 {
		return errors.New("WEAK_FINANCE_PASSWORD")
	}

	var auth models.OwnerFinanceAuth
	if err := s.db.First(&auth, "user_id = ?", userID).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return errors.New("FINANCE_PASSWORD_NOT_SET")
		}
		return err
	}

	if err := bcrypt.CompareHashAndPassword([]byte(auth.PasswordHash), []byte(currentPassword)); err != nil {
		return errors.New("INVALID_FINANCE_PASSWORD")
	}

	hashed, err := bcrypt.GenerateFromPassword([]byte(cleanNew), bcrypt.DefaultCost)
	if err != nil {
		return err
	}

	return s.db.Model(&auth).
		Where("id = ?", auth.ID).
		Updates(map[string]interface{}{
			"password_hash": string(hashed),
			"updated_at":    time.Now(),
		}).Error
}

func (s *FinanceAuthService) VerifyPassword(userID uuid.UUID, password string) (*FinanceTokenResult, error) {
	owner, err := s.ensureOwner(userID)
	if err != nil {
		return nil, err
	}

	var auth models.OwnerFinanceAuth
	if err := s.db.First(&auth, "user_id = ?", userID).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, errors.New("FINANCE_PASSWORD_NOT_SET")
		}
		return nil, err
	}

	if err := bcrypt.CompareHashAndPassword([]byte(auth.PasswordHash), []byte(password)); err != nil {
		return nil, errors.New("INVALID_FINANCE_PASSWORD")
	}

	secret := os.Getenv("JWT_SECRET")
	if secret == "" {
		secret = "bercukur_super_secret_key_2026"
	}

	ttl := 30 * time.Minute
	now := time.Now()
	claims := jwt.MapClaims{
		"sub":     owner.ID.String(),
		"user_id": owner.ID.String(),
		"role":    owner.Role,
		"purpose": "owner_finance",
		"iat":     now.Unix(),
		"exp":     now.Add(ttl).Unix(),
	}

	token := jwt.NewWithClaims(jwt.SigningMethodHS256, claims)
	signed, err := token.SignedString([]byte(secret))
	if err != nil {
		return nil, err
	}

	return &FinanceTokenResult{
		FinanceToken: signed,
		ExpiresInSec: int64(ttl.Seconds()),
	}, nil
}